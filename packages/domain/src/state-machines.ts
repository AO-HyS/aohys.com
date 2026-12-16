import { Effect } from "effect";

import {
  WRITABLE_MEDIA_STORAGE_PROVIDERS,
  type CaseStudyEvidenceStatus,
  type LeadStatus,
  type MediaStatus,
  type MediaStorageProvider,
  type PublicationAttemptState,
  type PublicationProviderStatus,
  type PublicationRequestState,
  type PublicationWorkflowOutcome,
  type ReleaseEnvironment,
  type RetryablePublicationProviderStatus,
  type WritableMediaStorageProvider,
} from "./enums.js";
import {
  conflictError,
  notFoundError,
  preconditionFailedError,
  rateLimitedError,
  validationError,
  type DomainError,
} from "./errors.js";

// ============================================================================
// 1. Publication lifecycle (publicationRequests & publicationAttempts)
// ============================================================================

export const PUBLICATION_DISPATCH_LEASE_MS = 5 * 60 * 1000;

const REQUEST_KEY_PATTERN = /^[a-f0-9]{64}$/;
const RUN_ID_PATTERN = /^\d+$/;
const GITHUB_RUN_URL_PATTERN =
  /^https:\/\/github\.com\/[^/]+\/[^/]+\/actions\/runs\/\d+$/;
const RELEASE_SHA_PATTERN = /^[a-f0-9]{40,64}$/i;

export const PUBLICATION_REQUEST_TRANSITIONS: Readonly<
  Record<PublicationRequestState, readonly PublicationRequestState[]>
> = {
  "published-locally": ["release-requested"], // domain-vocabulary-ok
  "release-requested": [
    "release-acknowledged",
    "release-failed",
    "rollback-needed",
    "deployed",
  ], // domain-vocabulary-ok
  "release-acknowledged": ["deployed", "release-failed"], // domain-vocabulary-ok
  "release-failed": ["release-requested"], // domain-vocabulary-ok
  "rollback-needed": ["deployed", "release-failed"], // domain-vocabulary-ok
  deployed: [],
};

export const PUBLICATION_ATTEMPT_TRANSITIONS: Readonly<
  Record<PublicationAttemptState, readonly PublicationAttemptState[]>
> = {
  scheduled: ["dispatching"], // domain-vocabulary-ok
  dispatching: ["acknowledged", "failed", "ambiguous"], // domain-vocabulary-ok
  acknowledged: ["failed"], // domain-vocabulary-ok
  failed: [],
  ambiguous: ["acknowledged", "failed"], // domain-vocabulary-ok
};

export function canTransitionPublicationRequestState(
  from: PublicationRequestState,
  to: PublicationRequestState,
): boolean {
  return PUBLICATION_REQUEST_TRANSITIONS[from].includes(to);
}

export function canTransitionPublicationAttemptState(
  from: PublicationAttemptState,
  to: PublicationAttemptState,
): boolean {
  return PUBLICATION_ATTEMPT_TRANSITIONS[from].includes(to);
}

export interface PublicationRequestSnapshot {
  readonly id: string;
  readonly requestKey: string;
  readonly targetEnvironment: ReleaseEnvironment;
  readonly state: PublicationRequestState;
  readonly retryable?: boolean | undefined;
  readonly latestAttemptNumber: number;
}

export interface PublicationAttemptSnapshot {
  readonly id: string;
  readonly requestId: string;
  readonly publicationAttemptId: string;
  readonly attemptNumber: number;
  readonly state: PublicationAttemptState;
  readonly retryable: boolean;
  readonly claimedAt?: number | undefined;
  readonly providerRunId?: string | undefined;
  readonly providerRunUrl?: string | undefined;
  readonly providerGitRef?: string | undefined;
  readonly providerReleaseSha?: string | undefined;
  readonly workflowOutcome?: PublicationWorkflowOutcome | undefined;
  readonly createdAt: number;
}

export interface PublicationReceiptSnapshot {
  readonly requestId: string;
  readonly attemptId: string;
  readonly publicationAttemptId: string;
  readonly requestKey: string;
  readonly targetEnvironment: ReleaseEnvironment;
  readonly gitRef?: string | undefined;
  readonly runId: string;
  readonly runUrl: string;
  readonly sha: string;
  readonly smokePassed: true;
}

/**
 * Only an initial `published-locally` request with zero attempts, or a
 * confirmed retryable `release-failed` request, may schedule a dispatch attempt.
 */
export function canSchedulePublicationAttempt(request: {
  readonly state: PublicationRequestState;
  readonly retryable?: boolean | undefined;
  readonly latestAttemptNumber: number;
}): boolean {
  return (
    (request.state === "published-locally" &&
      request.latestAttemptNumber === 0) ||
    (request.state === "release-failed" && request.retryable === true)
  );
}

export type SchedulePublicationAttemptResult =
  | { readonly shouldSchedule: false }
  | {
      readonly shouldSchedule: true;
      readonly attemptNumber: number;
      readonly publicationAttemptId: string;
      readonly attemptState: "scheduled";
      readonly requestState: "release-requested";
      readonly attemptRetryable: false;
    };

export function validateSchedulePublicationAttempt(input: {
  readonly request: PublicationRequestSnapshot;
  readonly providerConfigured: boolean;
}): Effect.Effect<SchedulePublicationAttemptResult, DomainError> {
  if (
    !input.providerConfigured ||
    !canSchedulePublicationAttempt(input.request)
  ) {
    return Effect.succeed({ shouldSchedule: false });
  }

  const attemptNumber = input.request.latestAttemptNumber + 1;
  return Effect.succeed({
    shouldSchedule: true,
    attemptNumber,
    publicationAttemptId: `${input.request.requestKey}.${attemptNumber}`,
    attemptState: "scheduled",
    requestState: "release-requested",
    attemptRetryable: false,
  });
}

export type ClaimPublicationAttemptResult =
  | { readonly status: "skipped" }
  | {
      readonly status: "claimed";
      readonly attemptId: string;
      readonly publicationAttemptId: string;
      readonly publicationRequestKey: string;
      readonly targetEnvironment: ReleaseEnvironment;
      readonly nextAttemptState: "dispatching";
      readonly claimedAt: number;
    };

export function validateClaimPublicationAttempt(input: {
  readonly attempt: PublicationAttemptSnapshot | null | undefined;
  readonly request: PublicationRequestSnapshot | null | undefined;
  readonly now: number;
}): Effect.Effect<ClaimPublicationAttemptResult, DomainError> {
  if (!Number.isFinite(input.now) || input.now < 0) {
    return Effect.fail(
      validationError("Claim timestamp must be a valid epoch time."),
    );
  }

  if (!input.attempt || input.attempt.state !== "scheduled") {
    return Effect.succeed({ status: "skipped" });
  }

  if (
    !input.request ||
    input.request.id !== input.attempt.requestId ||
    input.request.state !== "release-requested"
  ) {
    return Effect.succeed({ status: "skipped" });
  }

  return Effect.succeed({
    status: "claimed",
    attemptId: input.attempt.id,
    publicationAttemptId: input.attempt.publicationAttemptId,
    publicationRequestKey: input.request.requestKey,
    targetEnvironment: input.request.targetEnvironment,
    nextAttemptState: "dispatching",
    claimedAt: input.now,
  });
}

export type CompleteAttemptProviderResult =
  | {
      readonly status: "acknowledged";
      readonly runId?: string | undefined;
      readonly runUrl?: string | undefined;
    }
  | {
      readonly status: "failed";
      readonly retryable: boolean;
      readonly code: string;
      readonly message: string;
    }
  | {
      readonly status: "ambiguous";
      readonly retryable: false;
      readonly code: string;
      readonly message: string;
    };

export type CompletePublicationAttemptResult =
  | { readonly status: "skipped" }
  | {
      readonly status: "applied";
      readonly attemptState: "acknowledged";
      readonly attemptRetryable: false;
      readonly requestState: "release-acknowledged";
      readonly clearRequestRetryable: true;
      readonly providerRunId?: string;
      readonly providerRunUrl?: string;
    }
  | {
      readonly status: "applied";
      readonly attemptState: "failed" | "ambiguous"; // domain-vocabulary-ok
      readonly attemptRetryable: boolean;
      readonly requestState: "release-failed" | "rollback-needed"; // domain-vocabulary-ok
      readonly requestRetryable: boolean;
      readonly failureCode: string;
      readonly failureMessage: string;
    };

export function validateCompletePublicationAttempt(input: {
  readonly attempt: PublicationAttemptSnapshot | null | undefined;
  readonly request: PublicationRequestSnapshot | null | undefined;
  readonly hasExistingReceipt: boolean;
  readonly result: CompleteAttemptProviderResult;
}): Effect.Effect<CompletePublicationAttemptResult, DomainError> {
  if (!input.attempt || input.attempt.state !== "dispatching") {
    return Effect.succeed({ status: "skipped" });
  }

  if (!input.request || input.request.id !== input.attempt.requestId) {
    return Effect.fail(notFoundError("Publication request is missing."));
  }

  if (input.request.state === "deployed" || input.hasExistingReceipt) {
    return Effect.succeed({ status: "skipped" });
  }

  if (input.result.status === "acknowledged") {
    const runId = input.result.runId?.trim();
    const runUrl = input.result.runUrl?.trim();
    return Effect.succeed({
      status: "applied",
      attemptState: "acknowledged",
      attemptRetryable: false,
      requestState: "release-acknowledged",
      clearRequestRetryable: true,
      ...(runId ? { providerRunId: runId } : {}),
      ...(runUrl ? { providerRunUrl: runUrl } : {}),
    });
  }

  const ambiguous = input.result.status === "ambiguous";
  return Effect.succeed({
    status: "applied",
    attemptState: ambiguous ? "ambiguous" : "failed",
    attemptRetryable: input.result.retryable,
    requestState: ambiguous ? "rollback-needed" : "release-failed",
    requestRetryable: input.result.retryable,
    failureCode: input.result.code,
    failureMessage: input.result.message,
  });
}

function requireAuthorizationRef(
  authorizationRef: string | null | undefined,
  message = "This transition requires an authorization reference.",
): Effect.Effect<string, DomainError> {
  const trimmed = authorizationRef?.trim();
  if (!trimmed) {
    return Effect.fail(validationError(message));
  }
  return Effect.succeed(trimmed);
}

function requireBoundTarget(input: {
  readonly attempt: PublicationAttemptSnapshot;
  readonly request: PublicationRequestSnapshot | null | undefined;
  readonly expectedTarget: ReleaseEnvironment;
  readonly deploymentEnvironment: string | null | undefined;
}): Effect.Effect<PublicationRequestSnapshot, DomainError> {
  if (!input.request || input.request.id !== input.attempt.requestId) {
    return Effect.fail(
      notFoundError("Publication attempt does not belong to a request."),
    );
  }

  if (
    input.request.targetEnvironment !== input.expectedTarget ||
    input.deploymentEnvironment !== input.expectedTarget
  ) {
    return Effect.fail(
      preconditionFailedError(
        `Target mismatch: expected ${input.expectedTarget}, request targets ${input.request.targetEnvironment}, deployment is ${input.deploymentEnvironment ?? "unset"}.`,
      ),
    );
  }

  return Effect.succeed(input.request);
}

export interface StaleLeaseReconciliationResult {
  readonly requestState: "release-failed" | "rollback-needed"; // domain-vocabulary-ok
  readonly attemptState: "failed" | "ambiguous"; // domain-vocabulary-ok
  readonly retryable: boolean;
  readonly failureCode: "provider-run-not-found" | "provider-status-unknown";
  readonly failureMessage: string;
  readonly authorizationRef: string;
}

/**
 * Reconciles a `dispatching` attempt whose 5-minute claim lease has expired,
 * requiring non-empty operator authorizationRef and explicit provider status
 * check timestamped inside the stale lease window (`statusCheckedAt >= claimedAt + 5min`).
 */
export function validateStaleLeaseReconciliation(input: {
  readonly attempt: PublicationAttemptSnapshot | null | undefined;
  readonly request: PublicationRequestSnapshot | null | undefined;
  readonly providerStatus: PublicationProviderStatus;
  readonly statusCheckedAt: number;
  readonly expectedTarget: ReleaseEnvironment;
  readonly deploymentEnvironment: string | null | undefined;
  readonly authorizationRef: string | null | undefined;
  readonly now: number;
}): Effect.Effect<StaleLeaseReconciliationResult, DomainError> {
  return Effect.gen(function* () {
    if (!input.attempt) {
      return yield* Effect.fail(
        notFoundError("Publication attempt not found."),
      );
    }

    const request = yield* requireBoundTarget({
      attempt: input.attempt,
      request: input.request,
      expectedTarget: input.expectedTarget,
      deploymentEnvironment: input.deploymentEnvironment,
    });

    if (
      input.attempt.state !== "dispatching" ||
      input.attempt.claimedAt === undefined
    ) {
      return yield* Effect.fail(
        preconditionFailedError(
          "Only a claimed dispatching attempt can be reconciled.",
        ),
      );
    }

    const authorizationRef = yield* requireAuthorizationRef(
      input.authorizationRef,
      "Reconciling an attempt requires an authorization reference.",
    );

    const leaseExpiresAt =
      input.attempt.claimedAt + PUBLICATION_DISPATCH_LEASE_MS;
    if (
      !Number.isFinite(input.statusCheckedAt) ||
      !Number.isFinite(input.now) ||
      input.statusCheckedAt > input.now ||
      input.statusCheckedAt < leaseExpiresAt ||
      input.now < leaseExpiresAt
    ) {
      return yield* Effect.fail(
        preconditionFailedError(
          "Provider status check is outside the stale claim window.",
        ),
      );
    }

    if (request.state !== "release-requested") {
      return yield* Effect.fail(
        preconditionFailedError(
          "Publication request is not awaiting dispatch evidence.",
        ),
      );
    }

    const retryable = input.providerStatus === "not-found";
    return {
      requestState: retryable ? "release-failed" : "rollback-needed",
      attemptState: retryable ? "failed" : "ambiguous",
      retryable,
      failureCode: retryable
        ? "provider-run-not-found"
        : "provider-status-unknown",
      failureMessage: retryable
        ? "Provider status check confirmed that no workflow run exists."
        : "Provider status check could not prove whether a workflow run exists.",
      authorizationRef,
    } satisfies StaleLeaseReconciliationResult;
  });
}

export interface RetryScheduledAttemptResult {
  readonly attemptId: string;
  readonly requestKey: string;
  readonly publicationAttemptId: string;
  readonly providerStatus: RetryablePublicationProviderStatus;
  readonly authorizationRef: string;
}

/**
 * Validates operator recovery of an unclaimed `scheduled` attempt after a
 * confirmed `not-found` provider status check.
 */
export function validateRetryScheduledAttempt(input: {
  readonly attempt: PublicationAttemptSnapshot | null | undefined;
  readonly request: PublicationRequestSnapshot | null | undefined;
  readonly providerStatus: PublicationProviderStatus;
  readonly statusCheckedAt: number;
  readonly expectedTarget: ReleaseEnvironment;
  readonly deploymentEnvironment: string | null | undefined;
  readonly authorizationRef: string | null | undefined;
  readonly now: number;
}): Effect.Effect<RetryScheduledAttemptResult, DomainError> {
  return Effect.gen(function* () {
    if (!input.attempt) {
      return yield* Effect.fail(
        notFoundError("Publication attempt not found."),
      );
    }

    const request = yield* requireBoundTarget({
      attempt: input.attempt,
      request: input.request,
      expectedTarget: input.expectedTarget,
      deploymentEnvironment: input.deploymentEnvironment,
    });

    if (input.attempt.state !== "scheduled") {
      return yield* Effect.fail(
        preconditionFailedError(
          "Only an unclaimed scheduled attempt can be recovered.",
        ),
      );
    }

    if (input.providerStatus !== "not-found") {
      return yield* Effect.fail(
        preconditionFailedError(
          "Only a confirmed not-found provider status allows rescheduling.",
        ),
      );
    }

    const authorizationRef = yield* requireAuthorizationRef(
      input.authorizationRef,
      "Retrying a dispatch requires an authorization reference.",
    );

    if (
      !Number.isFinite(input.statusCheckedAt) ||
      !Number.isFinite(input.now) ||
      input.statusCheckedAt > input.now ||
      input.statusCheckedAt < input.attempt.createdAt
    ) {
      return yield* Effect.fail(
        validationError("Provider status check timestamp is invalid."),
      );
    }

    return {
      attemptId: input.attempt.id,
      requestKey: request.requestKey,
      publicationAttemptId: input.attempt.publicationAttemptId,
      providerStatus: input.providerStatus,
      authorizationRef,
    };
  });
}

export function expectedGitRefForTarget(
  targetEnvironment: ReleaseEnvironment,
): "refs/heads/main" | "refs/heads/develop" {
  return targetEnvironment === "production"
    ? "refs/heads/main"
    : "refs/heads/develop";
}

export function validateTargetGitRef(
  targetEnvironment: ReleaseEnvironment,
  gitRef: string,
): Effect.Effect<string, DomainError> {
  const expected = expectedGitRefForTarget(targetEnvironment);
  if (gitRef !== expected) {
    return Effect.fail(
      validationError("Publication target and Git ref correlation is invalid."),
    );
  }
  return Effect.succeed(gitRef);
}

export function validatePublicationCorrelationStrings(input: {
  readonly publicationRequestKey: string;
  readonly publicationAttemptId: string;
  readonly runId: string;
  readonly runUrl: string;
  readonly sha: string;
}): Effect.Effect<void, DomainError> {
  if (!REQUEST_KEY_PATTERN.test(input.publicationRequestKey)) {
    return Effect.fail(validationError("Publication request key is invalid."));
  }
  if (
    !input.publicationAttemptId.startsWith(`${input.publicationRequestKey}.`)
  ) {
    return Effect.fail(validationError("Publication attempt key is invalid."));
  }
  if (!RUN_ID_PATTERN.test(input.runId)) {
    return Effect.fail(validationError("Publication run id is invalid."));
  }
  if (
    !GITHUB_RUN_URL_PATTERN.test(input.runUrl) ||
    !input.runUrl.endsWith(`/actions/runs/${input.runId}`)
  ) {
    return Effect.fail(validationError("Publication run URL is invalid."));
  }
  if (!RELEASE_SHA_PATTERN.test(input.sha)) {
    return Effect.fail(validationError("Publication release SHA is invalid."));
  }
  return Effect.void;
}

export interface RecordReceiptTransitionResult {
  readonly requestKey: string;
  readonly state: "deployed";
  readonly duplicate: boolean;
  readonly nextAttemptState: "acknowledged";
  readonly attemptRetryable: false;
  readonly authorizationRef: string;
}

/**
 * Validates recording a post-smoke `PublicationReceipt`, which is the only
 * transition to `deployed`. Monotonic and strictly idempotent on identical
 * correlation evidence; any conflict fails closed.
 */
export function validateRecordPublicationReceipt(input: {
  readonly publicationRequestKey: string;
  readonly publicationAttemptId: string;
  readonly targetEnvironment: ReleaseEnvironment;
  readonly gitRef: string;
  readonly runId: string;
  readonly runUrl: string;
  readonly sha: string;
  readonly smokePassed: boolean;
  readonly authorizationRef: string | null | undefined;
  readonly request: PublicationRequestSnapshot | null | undefined;
  readonly attempt: PublicationAttemptSnapshot | null | undefined;
  readonly existingReceipt: PublicationReceiptSnapshot | null | undefined;
}): Effect.Effect<RecordReceiptTransitionResult, DomainError> {
  return Effect.gen(function* () {
    const authorizationRef = yield* requireAuthorizationRef(
      input.authorizationRef,
    );
    if (input.smokePassed !== true) {
      return yield* Effect.fail(
        preconditionFailedError(
          "Publication receipt requires smokePassed to be true.",
        ),
      );
    }

    yield* validatePublicationCorrelationStrings({
      publicationRequestKey: input.publicationRequestKey,
      publicationAttemptId: input.publicationAttemptId,
      runId: input.runId,
      runUrl: input.runUrl,
      sha: input.sha,
    });
    yield* validateTargetGitRef(input.targetEnvironment, input.gitRef);

    if (
      !input.request ||
      input.request.requestKey !== input.publicationRequestKey ||
      input.request.targetEnvironment !== input.targetEnvironment
    ) {
      return yield* Effect.fail(
        preconditionFailedError(
          "Publication receipt request correlation is invalid.",
        ),
      );
    }

    if (
      !input.attempt ||
      input.attempt.publicationAttemptId !== input.publicationAttemptId ||
      input.attempt.requestId !== input.request.id
    ) {
      return yield* Effect.fail(
        preconditionFailedError(
          "Publication receipt attempt correlation is invalid.",
        ),
      );
    }

    if (
      input.attempt.state !== "acknowledged" &&
      input.attempt.state !== "dispatching" &&
      input.attempt.state !== "ambiguous"
    ) {
      return yield* Effect.fail(
        preconditionFailedError(
          "Only an accepted or provider-ambiguous publication attempt accepts a receipt.",
        ),
      );
    }

    if (
      input.attempt.providerRunId &&
      input.attempt.providerRunId !== input.runId
    ) {
      return yield* Effect.fail(
        conflictError("Publication receipt run id correlation is invalid."),
      );
    }

    if (
      input.attempt.providerRunUrl &&
      input.attempt.providerRunUrl !== input.runUrl
    ) {
      return yield* Effect.fail(
        conflictError("Publication receipt run URL correlation is invalid."),
      );
    }

    if (input.existingReceipt) {
      const matches =
        input.existingReceipt.requestKey === input.publicationRequestKey &&
        input.existingReceipt.targetEnvironment === input.targetEnvironment &&
        input.existingReceipt.gitRef === input.gitRef &&
        input.existingReceipt.runId === input.runId &&
        input.existingReceipt.runUrl === input.runUrl &&
        input.existingReceipt.sha === input.sha &&
        input.existingReceipt.smokePassed === true;

      if (!matches) {
        return yield* Effect.fail(
          conflictError("Conflicting publication receipt rejected."),
        );
      }

      return {
        requestKey: input.request.requestKey,
        state: "deployed" as const,
        duplicate: true,
        nextAttemptState: "acknowledged" as const,
        attemptRetryable: false as const,
        authorizationRef,
      };
    }

    return {
      requestKey: input.request.requestKey,
      state: "deployed" as const,
      duplicate: false,
      nextAttemptState: "acknowledged" as const,
      attemptRetryable: false as const,
      authorizationRef,
    };
  });
}

export type ReconcileWorkflowOutcomeResult =
  | {
      readonly requestKey: string;
      readonly state: "deployed";
      readonly duplicate: true;
      readonly authorizationRef: string;
    }
  | {
      readonly requestKey: string;
      readonly state: "release-failed";
      readonly duplicate: true;
      readonly authorizationRef: string;
    }
  | {
      readonly requestKey: string;
      readonly state: "release-failed";
      readonly duplicate: false;
      readonly attemptState: "failed";
      readonly retryable: true;
      readonly failureCode: `workflow-${PublicationWorkflowOutcome}`;
      readonly failureMessage: string;
      readonly authorizationRef: string;
    };

/**
 * Validates a terminal Release Train workflow failure/cancellation callback.
 * Preserves monotonic `deployed` state and strict idempotency checks.
 */
export function validateReconcileWorkflowOutcome(input: {
  readonly publicationRequestKey: string;
  readonly publicationAttemptId: string;
  readonly targetEnvironment: ReleaseEnvironment;
  readonly gitRef: string;
  readonly runId: string;
  readonly runUrl: string;
  readonly releaseSha: string;
  readonly outcome: PublicationWorkflowOutcome;
  readonly authorizationRef: string | null | undefined;
  readonly request: PublicationRequestSnapshot | null | undefined;
  readonly attempt: PublicationAttemptSnapshot | null | undefined;
  readonly existingReceipt: PublicationReceiptSnapshot | null | undefined;
}): Effect.Effect<ReconcileWorkflowOutcomeResult, DomainError> {
  return Effect.gen(function* () {
    const authorizationRef = yield* requireAuthorizationRef(
      input.authorizationRef,
    );
    yield* validatePublicationCorrelationStrings({
      publicationRequestKey: input.publicationRequestKey,
      publicationAttemptId: input.publicationAttemptId,
      runId: input.runId,
      runUrl: input.runUrl,
      sha: input.releaseSha,
    });
    yield* validateTargetGitRef(input.targetEnvironment, input.gitRef);

    if (
      !input.request ||
      input.request.requestKey !== input.publicationRequestKey ||
      input.request.targetEnvironment !== input.targetEnvironment
    ) {
      return yield* Effect.fail(
        preconditionFailedError(
          "Publication outcome request correlation is invalid.",
        ),
      );
    }

    if (
      !input.attempt ||
      input.attempt.publicationAttemptId !== input.publicationAttemptId ||
      input.attempt.requestId !== input.request.id
    ) {
      return yield* Effect.fail(
        preconditionFailedError(
          "Publication outcome attempt correlation is invalid.",
        ),
      );
    }

    if (input.request.state === "deployed" || input.existingReceipt) {
      if (!input.existingReceipt) {
        return yield* Effect.fail(
          conflictError(
            "Deployed publication outcome requires receipt evidence.",
          ),
        );
      }

      const matchesReceipt =
        input.existingReceipt.requestId === input.request.id &&
        input.existingReceipt.attemptId === input.attempt.id &&
        input.existingReceipt.requestKey === input.publicationRequestKey &&
        input.existingReceipt.publicationAttemptId ===
          input.publicationAttemptId &&
        input.existingReceipt.targetEnvironment === input.targetEnvironment &&
        input.existingReceipt.gitRef === input.gitRef &&
        input.existingReceipt.runId === input.runId &&
        input.existingReceipt.runUrl === input.runUrl &&
        input.existingReceipt.sha === input.releaseSha &&
        input.existingReceipt.smokePassed === true &&
        input.attempt.providerRunId === input.runId &&
        input.attempt.providerRunUrl === input.runUrl &&
        input.attempt.providerGitRef === input.gitRef &&
        input.attempt.providerReleaseSha === input.releaseSha &&
        input.attempt.workflowOutcome === input.outcome;

      if (!matchesReceipt) {
        return yield* Effect.fail(
          conflictError(
            "Publication outcome conflicts with deployed receipt evidence.",
          ),
        );
      }

      return {
        requestKey: input.request.requestKey,
        state: "deployed" as const,
        duplicate: true as const,
        authorizationRef,
      };
    }

    if (input.attempt.workflowOutcome) {
      const matchesOutcome =
        input.attempt.workflowOutcome === input.outcome &&
        input.attempt.providerRunId === input.runId &&
        input.attempt.providerRunUrl === input.runUrl &&
        input.attempt.providerGitRef === input.gitRef &&
        input.attempt.providerReleaseSha === input.releaseSha;

      if (!matchesOutcome) {
        return yield* Effect.fail(
          conflictError("Conflicting publication workflow outcome rejected."),
        );
      }

      return {
        requestKey: input.request.requestKey,
        state: "release-failed" as const,
        duplicate: true as const,
        authorizationRef,
      };
    }

    if (
      input.attempt.state !== "acknowledged" &&
      input.attempt.state !== "dispatching" &&
      input.attempt.state !== "ambiguous"
    ) {
      return yield* Effect.fail(
        preconditionFailedError(
          "Only an accepted publication attempt accepts a workflow outcome.",
        ),
      );
    }

    if (
      input.attempt.providerRunId &&
      input.attempt.providerRunId !== input.runId
    ) {
      return yield* Effect.fail(
        conflictError("Publication outcome run id correlation is invalid."),
      );
    }

    if (
      input.attempt.providerRunUrl &&
      input.attempt.providerRunUrl !== input.runUrl
    ) {
      return yield* Effect.fail(
        conflictError("Publication outcome run URL correlation is invalid."),
      );
    }

    return {
      requestKey: input.request.requestKey,
      state: "release-failed" as const,
      duplicate: false as const,
      attemptState: "failed" as const,
      retryable: true as const,
      failureCode: `workflow-${input.outcome}` as const,
      failureMessage:
        "Release workflow reported a terminal unsuccessful outcome.",
      authorizationRef,
    };
  });
}

// ============================================================================
// 2. Lead intake & status lifecycle
// ============================================================================

export const LEAD_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
export const LEAD_RATE_LIMIT_MAX_PER_WINDOW = 3;
export const LEAD_RATE_LIMIT_MESSAGE =
  "Contact submission rate limit exceeded.";

export const LEAD_STATUS_TRANSITIONS: Readonly<
  Record<LeadStatus, readonly LeadStatus[]>
> = {
  new: ["reviewing", "closed"], // domain-vocabulary-ok
  reviewing: ["closed"], // domain-vocabulary-ok
  closed: ["reviewing"], // domain-vocabulary-ok
};

export function canTransitionLeadStatus(
  from: LeadStatus,
  to: LeadStatus,
): boolean {
  return from === to || LEAD_STATUS_TRANSITIONS[from].includes(to);
}

export interface LeadStatusTransitionResult {
  readonly status: LeadStatus;
  readonly changed: boolean;
}

export function validateLeadStatusTransition(
  current: LeadStatus,
  next: LeadStatus,
): Effect.Effect<LeadStatusTransitionResult, DomainError> {
  if (current === next) {
    return Effect.succeed({ status: next, changed: false });
  }

  if (!LEAD_STATUS_TRANSITIONS[current].includes(next)) {
    return Effect.fail(
      preconditionFailedError(
        `Cannot transition lead status from "${current}" to "${next}".`,
      ),
    );
  }

  return Effect.succeed({ status: next, changed: true });
}

export interface LeadRateLimitCheckResult {
  readonly allowed: true;
  readonly remainingAfterSubmission: number;
  readonly windowMs: number;
}

export function validateLeadIntakeRateLimit(input: {
  readonly recentSubmissionCount: number;
  readonly maxPerWindow?: number | undefined;
  readonly windowMs?: number | undefined;
}): Effect.Effect<LeadRateLimitCheckResult, DomainError> {
  const maxPerWindow = input.maxPerWindow ?? LEAD_RATE_LIMIT_MAX_PER_WINDOW;
  const windowMs = input.windowMs ?? LEAD_RATE_LIMIT_WINDOW_MS;

  if (
    !Number.isInteger(input.recentSubmissionCount) ||
    input.recentSubmissionCount < 0
  ) {
    return Effect.fail(
      validationError(
        "Recent submission count must be a non-negative integer.",
      ),
    );
  }

  if (!Number.isInteger(maxPerWindow) || maxPerWindow <= 0) {
    return Effect.fail(
      validationError("Rate limit threshold must be a positive integer."),
    );
  }

  if (!Number.isFinite(windowMs) || windowMs <= 0) {
    return Effect.fail(
      validationError("Rate limit window must be a positive duration."),
    );
  }

  if (input.recentSubmissionCount >= maxPerWindow) {
    return Effect.fail(rateLimitedError(LEAD_RATE_LIMIT_MESSAGE));
  }

  return Effect.succeed({
    allowed: true,
    remainingAfterSubmission: maxPerWindow - input.recentSubmissionCount - 1,
    windowMs,
  });
}

export interface LeadIntakeValidationResult {
  readonly status: "new";
  readonly remainingAfterSubmission: number;
}

export function validateLeadIntake(input: {
  readonly name: string;
  readonly email: string;
  readonly message: string;
  readonly consentToContact: boolean;
  readonly recentSubmissionCount: number;
  readonly maxPerWindow?: number | undefined;
  readonly windowMs?: number | undefined;
}): Effect.Effect<LeadIntakeValidationResult, DomainError> {
  return Effect.gen(function* () {
    if (input.name.trim().length === 0) {
      return yield* Effect.fail(validationError("Contact name is required."));
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
      return yield* Effect.fail(
        validationError("A valid contact email address is required."),
      );
    }
    if (input.message.trim().length === 0) {
      return yield* Effect.fail(
        validationError("Contact message is required."),
      );
    }
    if (input.consentToContact !== true) {
      return yield* Effect.fail(
        validationError("Consent to contact is required before submitting."),
      );
    }

    const rateLimit = yield* validateLeadIntakeRateLimit({
      recentSubmissionCount: input.recentSubmissionCount,
      maxPerWindow: input.maxPerWindow,
      windowMs: input.windowMs,
    });

    return {
      status: "new" as const,
      remainingAfterSubmission: rateLimit.remainingAfterSubmission,
    };
  });
}

// ============================================================================
// 3. Media metadata lifecycle
// ============================================================================

export const MEDIA_STATUS_TRANSITIONS: Readonly<
  Record<MediaStatus, readonly MediaStatus[]>
> = {
  draft: ["published", "archived"], // domain-vocabulary-ok
  published: ["draft", "archived"], // domain-vocabulary-ok
  archived: ["draft"], // domain-vocabulary-ok
};

export function canTransitionMediaStatus(
  from: MediaStatus,
  to: MediaStatus,
): boolean {
  return from === to || MEDIA_STATUS_TRANSITIONS[from].includes(to);
}

export interface MediaStatusTransitionResult {
  readonly status: MediaStatus;
  readonly changed: boolean;
}

export function validateMediaStatusTransition(
  current: MediaStatus,
  next: MediaStatus,
): Effect.Effect<MediaStatusTransitionResult, DomainError> {
  if (current === next) {
    return Effect.succeed({ status: next, changed: false });
  }

  if (!MEDIA_STATUS_TRANSITIONS[current].includes(next)) {
    return Effect.fail(
      preconditionFailedError(
        `Cannot transition media status from "${current}" to "${next}".`,
      ),
    );
  }

  return Effect.succeed({ status: next, changed: true });
}

export function assertWritableMediaStorageProvider(
  provider: MediaStorageProvider,
): Effect.Effect<WritableMediaStorageProvider, DomainError> {
  if (
    !(WRITABLE_MEDIA_STORAGE_PROVIDERS as readonly string[]).includes(provider)
  ) {
    return Effect.fail(
      preconditionFailedError(
        `Direct media uploads cannot target "${provider}"; use a writable storage provider.`,
      ),
    );
  }
  return Effect.succeed(provider as WritableMediaStorageProvider);
}

export interface MediaMetadataSnapshot {
  readonly id: string;
  readonly contentId?: string | undefined;
  readonly storageProvider: MediaStorageProvider;
  readonly status: MediaStatus;
  readonly selectedForPublic?: boolean | undefined;
  readonly selectedForPublicAt?: number | undefined;
}

function isMediaMarkedPublic(item: {
  readonly selectedForPublic?: boolean | undefined;
  readonly selectedForPublicAt?: number | undefined;
}): boolean {
  return (
    item.selectedForPublic === true || item.selectedForPublicAt !== undefined
  );
}

export interface CreateMediaValidationResult {
  readonly storageProvider: WritableMediaStorageProvider;
  readonly deselectSiblingIds: readonly string[];
}

export function validateCreateMediaMetadata(input: {
  readonly storageProvider: MediaStorageProvider;
  readonly storageKey: string;
  readonly altText: string;
  readonly contentId?: string | undefined;
  readonly selectedForPublic?: boolean | undefined;
  readonly siblings?: readonly MediaMetadataSnapshot[] | undefined;
}): Effect.Effect<CreateMediaValidationResult, DomainError> {
  return Effect.gen(function* () {
    const storageProvider = yield* assertWritableMediaStorageProvider(
      input.storageProvider,
    );

    if (input.storageKey.trim().length === 0) {
      return yield* Effect.fail(
        validationError("Media storageKey must not be empty."),
      );
    }

    if (input.altText.trim().length === 0) {
      return yield* Effect.fail(
        validationError("Media altText must not be empty."),
      );
    }

    const deselectSiblingIds =
      input.selectedForPublic === true && input.contentId
        ? (input.siblings ?? [])
            .filter(
              (sibling) =>
                sibling.contentId === input.contentId &&
                isMediaMarkedPublic(sibling),
            )
            .map((sibling) => sibling.id)
        : [];

    return {
      storageProvider,
      deselectSiblingIds,
    };
  });
}

export interface SelectMediaForPublicResult {
  readonly mediaId: string;
  readonly nextStatus: MediaStatus;
  readonly selectedForPublic: true;
  readonly deselectSiblingIds: readonly string[];
}

/**
 * Enforces project ownership and `selectedForPublic` exclusivity across all
 * sibling media items for the same `contentId`. Selecting an `archived` item
 * restores it to `draft` before publication.
 */
export function validateSelectMediaForPublic(input: {
  readonly media: MediaMetadataSnapshot | null | undefined;
  readonly contentId: string;
  readonly siblings: readonly MediaMetadataSnapshot[];
}): Effect.Effect<SelectMediaForPublicResult, DomainError> {
  if (!input.media) {
    return Effect.fail(notFoundError("Media item not found."));
  }

  if (input.media.contentId !== input.contentId) {
    return Effect.fail(
      preconditionFailedError(
        "Selected media does not belong to this project.",
      ),
    );
  }

  const deselectSiblingIds = input.siblings
    .filter(
      (sibling) =>
        sibling.id !== input.media?.id &&
        sibling.contentId === input.contentId &&
        isMediaMarkedPublic(sibling),
    )
    .map((sibling) => sibling.id);

  const nextStatus: MediaStatus =
    input.media.status === "archived" ? "draft" : input.media.status;

  return Effect.succeed({
    mediaId: input.media.id,
    nextStatus,
    selectedForPublic: true,
    deselectSiblingIds,
  });
}

export interface ArchiveMediaResult {
  readonly mediaId: string;
  readonly nextStatus: "archived";
  readonly selectedForPublic: false;
  readonly clearSelectedForPublicAt: true;
}

export function validateArchiveMedia(input: {
  readonly media: MediaMetadataSnapshot | null | undefined;
  readonly contentId: string;
}): Effect.Effect<ArchiveMediaResult, DomainError> {
  if (!input.media) {
    return Effect.fail(notFoundError("Media item not found."));
  }

  if (input.media.contentId !== input.contentId) {
    return Effect.fail(
      preconditionFailedError(
        "Selected media does not belong to this project.",
      ),
    );
  }

  return Effect.succeed({
    mediaId: input.media.id,
    nextStatus: "archived",
    selectedForPublic: false,
    clearSelectedForPublicAt: true,
  });
}

export interface DeleteMediaResult {
  readonly mediaId: string;
}

export function validateDeleteMedia(input: {
  readonly media: MediaMetadataSnapshot | null | undefined;
  readonly contentId: string;
  readonly allowPublishedDelete?: boolean | undefined;
}): Effect.Effect<DeleteMediaResult, DomainError> {
  if (!input.media) {
    return Effect.fail(notFoundError("Media item not found."));
  }

  if (input.media.contentId !== input.contentId) {
    return Effect.fail(
      preconditionFailedError(
        "Selected media does not belong to this project.",
      ),
    );
  }

  if (
    input.allowPublishedDelete !== true &&
    (input.media.status === "published" ||
      input.media.selectedForPublic === true)
  ) {
    return Effect.fail(
      preconditionFailedError(
        "Archive or deselect published media before deleting it.",
      ),
    );
  }

  return Effect.succeed({ mediaId: input.media.id });
}

// ============================================================================
// 4. Case study evidence status lifecycle
// ============================================================================

export const CASE_STUDY_EVIDENCE_TRANSITIONS: Readonly<
  Record<CaseStudyEvidenceStatus, readonly CaseStudyEvidenceStatus[]>
> = {
  missing: ["sanitized"], // domain-vocabulary-ok
  sanitized: ["published", "missing"], // domain-vocabulary-ok
  published: ["sanitized", "missing"], // domain-vocabulary-ok
};

export function canTransitionCaseStudyEvidenceStatus(
  from: CaseStudyEvidenceStatus,
  to: CaseStudyEvidenceStatus,
): boolean {
  return from === to || CASE_STUDY_EVIDENCE_TRANSITIONS[from].includes(to);
}

export interface CaseStudyEvidenceTransitionResult {
  readonly evidenceStatus: CaseStudyEvidenceStatus;
  readonly changed: boolean;
}

export function validateCaseStudyEvidenceTransition(
  current: CaseStudyEvidenceStatus,
  next: CaseStudyEvidenceStatus,
): Effect.Effect<CaseStudyEvidenceTransitionResult, DomainError> {
  if (current === next) {
    return Effect.succeed({ evidenceStatus: next, changed: false });
  }

  if (!CASE_STUDY_EVIDENCE_TRANSITIONS[current].includes(next)) {
    return Effect.fail(
      preconditionFailedError(
        current === "missing" && next === "published"
          ? "Case study evidence must be sanitized before it can be published."
          : `Cannot transition case study evidence status from "${current}" to "${next}".`,
      ),
    );
  }

  return Effect.succeed({ evidenceStatus: next, changed: true });
}
