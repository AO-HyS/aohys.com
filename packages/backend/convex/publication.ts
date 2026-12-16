import {
  validateClaimPublicationAttempt,
  validateCompletePublicationAttempt,
  validateReconcileWorkflowOutcome,
  validateRecordPublicationReceipt,
  validateRetryScheduledAttempt,
  validateStaleLeaseReconciliation,
  type PublicationAttemptSnapshot,
  type PublicationReceiptSnapshot,
  type PublicationRequestSnapshot,
} from "@aohys/domain";
import { runBoundaryEffect } from "@aohys/effect-convex";
import { v } from "convex/values";
import { internal } from "./_generated/api.js";
import type { Doc, Id } from "./_generated/dataModel.js";
import { internalMutation, internalQuery } from "./_generated/server.js";
import {
  insertAuditEvent,
  operatorActor,
  operatorInputValidator,
  systemActor,
} from "./lib/audit.js";
import {
  publicationProviderStatusValidator,
  publicationWorkflowOutcomeValidator,
  releaseEnvironmentValidator,
  retryablePublicationProviderStatusValidator,
} from "./lib/validators.js";
import {
  publishDurablyArgs,
  publishDurablyHandler,
  publishDurablyReturns,
} from "./model/publication.js";

function toRequestSnapshot(
  request: Doc<"publicationRequests">,
): PublicationRequestSnapshot {
  return {
    id: request._id,
    requestKey: request.requestKey,
    targetEnvironment: request.targetEnvironment,
    state: request.state,
    retryable: request.retryable,
    latestAttemptNumber: request.latestAttemptNumber,
  };
}

function toAttemptSnapshot(
  attempt: Doc<"publicationAttempts">,
): PublicationAttemptSnapshot {
  return {
    id: attempt._id,
    requestId: attempt.requestId,
    publicationAttemptId: attempt.publicationAttemptId,
    attemptNumber: attempt.attemptNumber,
    state: attempt.state,
    retryable: attempt.retryable,
    claimedAt: attempt.claimedAt,
    providerRunId: attempt.providerRunId,
    providerRunUrl: attempt.providerRunUrl,
    providerGitRef: attempt.providerGitRef,
    providerReleaseSha: attempt.providerReleaseSha,
    workflowOutcome: attempt.workflowOutcome,
    createdAt: attempt.createdAt,
  };
}

function toReceiptSnapshot(
  receipt: Doc<"publicationReceipts">,
): PublicationReceiptSnapshot {
  return {
    requestId: receipt.requestId,
    attemptId: receipt.attemptId,
    publicationAttemptId: receipt.publicationAttemptId,
    requestKey: receipt.requestKey,
    targetEnvironment: receipt.targetEnvironment,
    gitRef: receipt.gitRef,
    runId: receipt.runId,
    runUrl: receipt.runUrl,
    sha: receipt.sha,
    smokePassed: receipt.smokePassed,
  };
}

const claimResultValidator = v.union(
  v.object({ status: v.literal("skipped") }),
  v.object({
    status: v.literal("claimed"),
    attemptId: v.id("publicationAttempts"),
    publicationAttemptId: v.string(),
    publicationRequestKey: v.string(),
    targetEnvironment: releaseEnvironmentValidator,
  }),
);

export const publishFromDashboard = internalMutation({
  args: publishDurablyArgs,
  returns: publishDurablyReturns,
  handler: publishDurablyHandler,
});

export const claimAttempt = internalMutation({
  args: { attemptId: v.id("publicationAttempts") },
  returns: claimResultValidator,
  handler: async (ctx, args) => {
    const attempt = await ctx.db.get("publicationAttempts", args.attemptId);
    const request = attempt
      ? await ctx.db.get("publicationRequests", attempt.requestId)
      : null;
    const now = Date.now();

    const claim = await runBoundaryEffect(
      validateClaimPublicationAttempt({
        attempt: attempt ? toAttemptSnapshot(attempt) : null,
        request: request ? toRequestSnapshot(request) : null,
        now,
      }),
      { mode: "transaction" },
    );

    if (claim.status === "skipped" || !attempt || !request) {
      return { status: "skipped" as const };
    }

    await ctx.db.patch("publicationAttempts", attempt._id, {
      state: claim.nextAttemptState,
      claimedAt: claim.claimedAt,
      updatedAt: claim.claimedAt,
    });
    await insertAuditEvent(ctx, {
      actor: systemActor(attempt.publicationAttemptId),
      verb: "publication:claimAttempt",
      target: {
        requestKey: request.requestKey,
        publicationAttemptId: attempt.publicationAttemptId,
      },
      outcome: "committed",
    });
    return {
      status: "claimed" as const,
      attemptId: attempt._id,
      publicationAttemptId: claim.publicationAttemptId,
      publicationRequestKey: claim.publicationRequestKey,
      targetEnvironment: claim.targetEnvironment,
    };
  },
});

export const reconcileDispatchingAfterStatusCheck = internalMutation({
  args: {
    attemptId: v.id("publicationAttempts"),
    providerStatus: publicationProviderStatusValidator,
    statusCheckedAt: v.number(),
    expectedTarget: releaseEnvironmentValidator,
    operator: operatorInputValidator,
  },
  returns: v.object({
    state: v.union(v.literal("release-failed"), v.literal("rollback-needed")),
    retryable: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const attempt = await ctx.db.get("publicationAttempts", args.attemptId);
    const request = attempt
      ? await ctx.db.get("publicationRequests", attempt.requestId)
      : null;
    const now = Date.now();

    const decision = await runBoundaryEffect(
      validateStaleLeaseReconciliation({
        attempt: attempt ? toAttemptSnapshot(attempt) : null,
        request: request ? toRequestSnapshot(request) : null,
        providerStatus: args.providerStatus,
        statusCheckedAt: args.statusCheckedAt,
        expectedTarget: args.expectedTarget,
        deploymentEnvironment: process.env.AOHYS_ENV,
        authorizationRef: args.operator.authorizationRef,
        now,
      }),
      { mode: "transaction" },
    );

    if (!attempt || !request) {
      throw new Error("Publication attempt or request is missing.");
    }

    await Promise.all([
      ctx.db.patch("publicationAttempts", attempt._id, {
        state: decision.attemptState,
        retryable: decision.retryable,
        failureCode: decision.failureCode,
        failureMessage: decision.failureMessage,
        updatedAt: now,
      }),
      ctx.db.patch("publicationRequests", request._id, {
        state: decision.requestState,
        retryable: decision.retryable,
        updatedAt: now,
      }),
    ]);
    await insertAuditEvent(ctx, {
      actor: await operatorActor(ctx, args.operator),
      verb: "publication:reconcileDispatchingAfterStatusCheck",
      target: {
        requestKey: request.requestKey,
        publicationAttemptId: attempt.publicationAttemptId,
        providerStatus: args.providerStatus,
        result: decision.requestState,
      },
      outcome: "committed",
    });
    return { state: decision.requestState, retryable: decision.retryable };
  },
});

export const completeAttempt = internalMutation({
  args: {
    attemptId: v.id("publicationAttempts"),
    result: v.union(
      v.object({
        status: v.literal("acknowledged"),
        runId: v.optional(v.string()),
        runUrl: v.optional(v.string()),
      }),
      v.object({
        status: v.literal("failed"),
        retryable: v.boolean(),
        code: v.string(),
        message: v.string(),
      }),
      v.object({
        status: v.literal("ambiguous"),
        retryable: v.literal(false),
        code: v.string(),
        message: v.string(),
      }),
    ),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const attempt = await ctx.db.get("publicationAttempts", args.attemptId);
    const request = attempt
      ? await ctx.db.get("publicationRequests", attempt.requestId)
      : null;
    const receipt = attempt
      ? await ctx.db
          .query("publicationReceipts")
          .withIndex("by_publication_attempt_id", (query) =>
            query.eq("publicationAttemptId", attempt.publicationAttemptId),
          )
          .unique()
      : null;

    const decision = await runBoundaryEffect(
      validateCompletePublicationAttempt({
        attempt: attempt ? toAttemptSnapshot(attempt) : null,
        request: request ? toRequestSnapshot(request) : null,
        hasExistingReceipt: Boolean(receipt),
        result: args.result,
      }),
      { mode: "transaction" },
    );

    if (decision.status === "skipped" || !attempt || !request) {
      return null;
    }

    const now = Date.now();
    await insertAuditEvent(ctx, {
      actor: systemActor(attempt.publicationAttemptId),
      verb: "publication:completeAttempt",
      target: {
        requestKey: request.requestKey,
        publicationAttemptId: attempt.publicationAttemptId,
        result: args.result.status,
      },
      outcome: "committed",
    });

    if (decision.attemptState === "acknowledged") {
      await Promise.all([
        ctx.db.patch("publicationAttempts", attempt._id, {
          state: decision.attemptState,
          retryable: decision.attemptRetryable,
          ...(decision.providerRunId
            ? { providerRunId: decision.providerRunId }
            : {}),
          ...(decision.providerRunUrl
            ? { providerRunUrl: decision.providerRunUrl }
            : {}),
          updatedAt: now,
        }),
        ctx.db.patch("publicationRequests", request._id, {
          state: decision.requestState,
          retryable: undefined,
          updatedAt: now,
        }),
      ]);
      return null;
    }

    await Promise.all([
      ctx.db.patch("publicationAttempts", attempt._id, {
        state: decision.attemptState,
        retryable: decision.attemptRetryable,
        failureCode: decision.failureCode,
        failureMessage: decision.failureMessage,
        updatedAt: now,
      }),
      ctx.db.patch("publicationRequests", request._id, {
        state: decision.requestState,
        retryable: decision.requestRetryable,
        updatedAt: now,
      }),
    ]);
    return null;
  },
});

export const retryScheduledAfterStatusCheck = internalMutation({
  args: {
    attemptId: v.id("publicationAttempts"),
    providerStatus: retryablePublicationProviderStatusValidator,
    statusCheckedAt: v.number(),
    expectedTarget: releaseEnvironmentValidator,
    operator: operatorInputValidator,
  },
  returns: v.id("_scheduled_functions"),
  handler: async (ctx, args): Promise<Id<"_scheduled_functions">> => {
    const attempt = await ctx.db.get("publicationAttempts", args.attemptId);
    const request = attempt
      ? await ctx.db.get("publicationRequests", attempt.requestId)
      : null;
    const now = Date.now();

    const decision = await runBoundaryEffect(
      validateRetryScheduledAttempt({
        attempt: attempt ? toAttemptSnapshot(attempt) : null,
        request: request ? toRequestSnapshot(request) : null,
        providerStatus: args.providerStatus,
        statusCheckedAt: args.statusCheckedAt,
        expectedTarget: args.expectedTarget,
        deploymentEnvironment: process.env.AOHYS_ENV,
        authorizationRef: args.operator.authorizationRef,
        now,
      }),
      { mode: "transaction" },
    );

    if (!attempt || !request) {
      throw new Error("Publication attempt or request is missing.");
    }

    const jobId: Id<"_scheduled_functions"> = await ctx.scheduler.runAfter(
      0,
      internal.publicationActions.dispatch,
      {
        attemptId: attempt._id,
      },
    );
    await ctx.db.patch("publicationAttempts", attempt._id, {
      schedulerJobId: jobId,
      updatedAt: Date.now(),
    });
    await insertAuditEvent(ctx, {
      actor: await operatorActor(ctx, args.operator),
      verb: "publication:retryScheduledAfterStatusCheck",
      target: {
        requestKey: decision.requestKey,
        publicationAttemptId: decision.publicationAttemptId,
        providerStatus: decision.providerStatus,
      },
      outcome: "committed",
    });
    return jobId;
  },
});

export const recordReceipt = internalMutation({
  args: {
    publicationRequestKey: v.string(),
    publicationAttemptId: v.string(),
    targetEnvironment: releaseEnvironmentValidator,
    gitRef: v.string(),
    runId: v.string(),
    runUrl: v.string(),
    sha: v.string(),
    smokePassed: v.literal(true),
    operator: operatorInputValidator,
  },
  returns: v.object({
    requestKey: v.string(),
    state: v.literal("deployed"),
    duplicate: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const [request, attempt, existing] = await Promise.all([
      ctx.db
        .query("publicationRequests")
        .withIndex("by_request_key", (query) =>
          query.eq("requestKey", args.publicationRequestKey),
        )
        .unique(),
      ctx.db
        .query("publicationAttempts")
        .withIndex("by_publication_attempt_id", (query) =>
          query.eq("publicationAttemptId", args.publicationAttemptId),
        )
        .unique(),
      ctx.db
        .query("publicationReceipts")
        .withIndex("by_publication_attempt_id", (query) =>
          query.eq("publicationAttemptId", args.publicationAttemptId),
        )
        .unique(),
    ]);

    const decision = await runBoundaryEffect(
      validateRecordPublicationReceipt({
        publicationRequestKey: args.publicationRequestKey,
        publicationAttemptId: args.publicationAttemptId,
        targetEnvironment: args.targetEnvironment,
        gitRef: args.gitRef,
        runId: args.runId,
        runUrl: args.runUrl,
        sha: args.sha,
        smokePassed: args.smokePassed,
        authorizationRef: args.operator.authorizationRef,
        request: request ? toRequestSnapshot(request) : null,
        attempt: attempt ? toAttemptSnapshot(attempt) : null,
        existingReceipt: existing ? toReceiptSnapshot(existing) : null,
      }),
      { mode: "transaction" },
    );

    if (decision.duplicate) {
      return {
        requestKey: decision.requestKey,
        state: decision.state,
        duplicate: true,
      };
    }

    if (!request || !attempt) {
      throw new Error("Publication request or attempt is missing.");
    }

    const now = Date.now();
    await ctx.db.insert("publicationReceipts", {
      requestId: request._id,
      attemptId: attempt._id,
      publicationAttemptId: args.publicationAttemptId,
      requestKey: args.publicationRequestKey,
      targetEnvironment: args.targetEnvironment,
      gitRef: args.gitRef,
      runId: args.runId,
      runUrl: args.runUrl,
      sha: args.sha,
      smokePassed: true,
      receivedAt: now,
    });
    await insertAuditEvent(ctx, {
      actor: await operatorActor(ctx, args.operator),
      verb: "publication:recordReceipt",
      target: {
        requestKey: args.publicationRequestKey,
        publicationAttemptId: args.publicationAttemptId,
        runId: args.runId,
      },
      outcome: "committed",
    });
    await Promise.all([
      ctx.db.patch("publicationRequests", request._id, {
        state: decision.state,
        retryable: undefined,
        updatedAt: now,
      }),
      ctx.db.patch("publicationAttempts", attempt._id, {
        ...(attempt.state === "acknowledged"
          ? {}
          : {
              state: decision.nextAttemptState,
              retryable: decision.attemptRetryable,
            }),
        providerRunId: args.runId,
        providerRunUrl: args.runUrl,
        providerGitRef: args.gitRef,
        providerReleaseSha: args.sha,
        updatedAt: now,
      }),
    ]);
    return {
      requestKey: decision.requestKey,
      state: decision.state,
      duplicate: false,
    };
  },
});

export const reconcileWorkflowOutcome = internalMutation({
  args: {
    publicationRequestKey: v.string(),
    publicationAttemptId: v.string(),
    targetEnvironment: releaseEnvironmentValidator,
    gitRef: v.string(),
    runId: v.string(),
    runUrl: v.string(),
    releaseSha: v.string(),
    outcome: publicationWorkflowOutcomeValidator,
    operator: operatorInputValidator,
  },
  returns: v.object({
    requestKey: v.string(),
    state: v.union(v.literal("release-failed"), v.literal("deployed")),
    duplicate: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const [request, attempt, receipt] = await Promise.all([
      ctx.db
        .query("publicationRequests")
        .withIndex("by_request_key", (query) =>
          query.eq("requestKey", args.publicationRequestKey),
        )
        .unique(),
      ctx.db
        .query("publicationAttempts")
        .withIndex("by_publication_attempt_id", (query) =>
          query.eq("publicationAttemptId", args.publicationAttemptId),
        )
        .unique(),
      ctx.db
        .query("publicationReceipts")
        .withIndex("by_publication_attempt_id", (query) =>
          query.eq("publicationAttemptId", args.publicationAttemptId),
        )
        .unique(),
    ]);

    const decision = await runBoundaryEffect(
      validateReconcileWorkflowOutcome({
        publicationRequestKey: args.publicationRequestKey,
        publicationAttemptId: args.publicationAttemptId,
        targetEnvironment: args.targetEnvironment,
        gitRef: args.gitRef,
        runId: args.runId,
        runUrl: args.runUrl,
        releaseSha: args.releaseSha,
        outcome: args.outcome,
        authorizationRef: args.operator.authorizationRef,
        request: request ? toRequestSnapshot(request) : null,
        attempt: attempt ? toAttemptSnapshot(attempt) : null,
        existingReceipt: receipt ? toReceiptSnapshot(receipt) : null,
      }),
      { mode: "transaction" },
    );

    if (decision.duplicate) {
      return {
        requestKey: decision.requestKey,
        state: decision.state,
        duplicate: true,
      };
    }

    if (!request || !attempt) {
      throw new Error("Publication request or attempt is missing.");
    }

    const now = Date.now();
    await Promise.all([
      ctx.db.patch("publicationAttempts", attempt._id, {
        state: decision.attemptState,
        retryable: decision.retryable,
        providerRunId: args.runId,
        providerRunUrl: args.runUrl,
        providerGitRef: args.gitRef,
        providerReleaseSha: args.releaseSha,
        workflowOutcome: args.outcome,
        workflowOutcomeAt: now,
        failureCode: decision.failureCode,
        failureMessage: decision.failureMessage,
        updatedAt: now,
      }),
      ctx.db.patch("publicationRequests", request._id, {
        state: decision.state,
        retryable: decision.retryable,
        updatedAt: now,
      }),
    ]);
    await insertAuditEvent(ctx, {
      actor: await operatorActor(ctx, args.operator),
      verb: "publication:reconcileWorkflowOutcome",
      target: {
        requestKey: decision.requestKey,
        publicationAttemptId: attempt.publicationAttemptId,
        runId: args.runId,
        result: args.outcome,
      },
      outcome: "committed",
    });
    return {
      requestKey: decision.requestKey,
      state: decision.state,
      duplicate: false,
    };
  },
});

const STATUS_HISTORY_LIMIT = 50;

// Read-only view for the publication CLI: this deployment's environment and,
// for one request (by key or by one of its attempts), its attempts and
// receipts.
export const status = internalQuery({
  args: {
    requestKey: v.optional(v.string()),
    publicationAttemptId: v.optional(v.string()),
  },
  returns: v.object({
    deploymentEnvironment: v.union(v.string(), v.null()),
    request: v.union(
      v.null(),
      v.object({
        requestKey: v.string(),
        targetEnvironment: releaseEnvironmentValidator,
        state: v.string(),
        retryable: v.optional(v.boolean()),
        requestedBy: v.string(),
        updatedAt: v.number(),
      }),
    ),
    attempts: v.array(
      v.object({
        attemptId: v.id("publicationAttempts"),
        publicationAttemptId: v.string(),
        attemptNumber: v.number(),
        state: v.string(),
        retryable: v.optional(v.boolean()),
        claimedAt: v.optional(v.number()),
        failureCode: v.optional(v.string()),
        providerRunUrl: v.optional(v.string()),
        updatedAt: v.number(),
      }),
    ),
    receipts: v.array(
      v.object({
        publicationAttemptId: v.string(),
        runUrl: v.string(),
        sha: v.string(),
        receivedAt: v.number(),
      }),
    ),
    // The attempt asked for by publicationAttemptId, whatever its position.
    requestedAttemptId: v.optional(v.id("publicationAttempts")),
    // True when the request has more attempts or receipts than listed.
    truncated: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const deploymentEnvironment = process.env.AOHYS_ENV ?? null;
    let request: Doc<"publicationRequests"> | null = null;
    if (args.requestKey) {
      request = await ctx.db
        .query("publicationRequests")
        .withIndex("by_request_key", (query) =>
          query.eq("requestKey", args.requestKey ?? ""),
        )
        .unique();
    }
    let requested: Doc<"publicationAttempts"> | null = null;
    if (!args.requestKey && args.publicationAttemptId) {
      requested = await ctx.db
        .query("publicationAttempts")
        .withIndex("by_publication_attempt_id", (query) =>
          query.eq("publicationAttemptId", args.publicationAttemptId ?? ""),
        )
        .unique();
      request = requested
        ? await ctx.db.get("publicationRequests", requested.requestId)
        : null;
    }
    if (!request)
      return {
        deploymentEnvironment,
        request: null,
        attempts: [],
        receipts: [],
        truncated: false,
      };
    const requestId = request._id;
    // The latest attempts, plus the requested one wherever it sits.
    const latest = await ctx.db
      .query("publicationAttempts")
      .withIndex("by_request_id_and_attempt_number", (query) =>
        query.eq("requestId", requestId),
      )
      .order("desc")
      .take(STATUS_HISTORY_LIMIT + 1);
    const receiptRows = await ctx.db
      .query("publicationReceipts")
      .withIndex("by_request_id", (query) => query.eq("requestId", requestId))
      .take(STATUS_HISTORY_LIMIT + 1);
    const truncated =
      latest.length > STATUS_HISTORY_LIMIT ||
      receiptRows.length > STATUS_HISTORY_LIMIT;
    const attempts = latest.slice(0, STATUS_HISTORY_LIMIT);
    if (requested && !attempts.some((attempt) => attempt._id === requested._id))
      attempts.push(requested);
    const receipts = receiptRows.slice(0, STATUS_HISTORY_LIMIT);
    return {
      deploymentEnvironment,
      request: {
        requestKey: request.requestKey,
        targetEnvironment: request.targetEnvironment,
        state: request.state,
        ...(request.retryable === undefined
          ? {}
          : { retryable: request.retryable }),
        requestedBy: request.requestedBy,
        updatedAt: request.updatedAt,
      },
      attempts: attempts.map((attempt) => ({
        attemptId: attempt._id,
        publicationAttemptId: attempt.publicationAttemptId,
        attemptNumber: attempt.attemptNumber,
        state: attempt.state,
        ...(attempt.retryable === undefined
          ? {}
          : { retryable: attempt.retryable }),
        ...(attempt.claimedAt === undefined
          ? {}
          : { claimedAt: attempt.claimedAt }),
        ...(attempt.failureCode ? { failureCode: attempt.failureCode } : {}),
        ...(attempt.providerRunUrl
          ? { providerRunUrl: attempt.providerRunUrl }
          : {}),
        updatedAt: attempt.updatedAt,
      })),
      receipts: receipts.map((receipt) => ({
        publicationAttemptId: receipt.publicationAttemptId,
        runUrl: receipt.runUrl,
        sha: receipt.sha,
        receivedAt: receipt.receivedAt,
      })),
      ...(requested ? { requestedAttemptId: requested._id } : {}),
      truncated,
    };
  },
});
