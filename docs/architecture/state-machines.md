# AOHYS — Explicit State Machines & Domain Invariants

The single executable source of truth for these transitions lives in [`packages/domain/src/state-machines.ts`](../../packages/domain/src/state-machines.ts). Every validator is a pure function returning `Effect.Effect<Result, DomainError>` so Convex mutations (via `@aohys/effect-convex`) and dashboard preflight checks enforce identical invariants.

## 1. Publication Lifecycle (`publicationRequests` & `publicationAttempts`)

### Request States (`PublicationRequestState`)

Closed states: `published-locally`, `release-requested`, `release-acknowledged`, `release-failed`, `deployed`, `rollback-needed`.

```mermaid
stateDiagram-v2
  [*] --> published-locally : createRequest
  published-locally --> release-requested : scheduleAttempt (attempt 1)
  release-requested --> release-acknowledged : completeAttempt (acknowledged)
  release-requested --> release-failed : completeAttempt (failed) / stale-lease not-found
  release-requested --> rollback-needed : completeAttempt (ambiguous) / stale-lease unknown
  release-requested --> deployed : recordReceipt (smokePassed=true)
  release-acknowledged --> deployed : recordReceipt (smokePassed=true)
  release-acknowledged --> release-failed : reconcileWorkflowOutcome (failure/cancelled)
  release-failed --> release-requested : retry publish (only if retryable=true)
  rollback-needed --> deployed : recordReceipt (stronger post-smoke evidence)
  rollback-needed --> release-failed : reconcileWorkflowOutcome (terminal failure/cancelled)
  deployed --> [*]
```

### Attempt States (`PublicationAttemptState`)

Closed states: `scheduled`, `dispatching`, `acknowledged`, `failed`, `ambiguous`.

```mermaid
stateDiagram-v2
  [*] --> scheduled : scheduleAttempt
  scheduled --> dispatching : claimAttempt (OCC + 5m lease)
  dispatching --> acknowledged : completeAttempt / recordReceipt
  dispatching --> failed : completeAttempt (failed) / stale-lease not-found / workflow outcome
  dispatching --> ambiguous : completeAttempt (ambiguous) / stale-lease unknown
  acknowledged --> failed : reconcileWorkflowOutcome (failure/cancelled)
  ambiguous --> acknowledged : recordReceipt (post-smoke receipt)
  ambiguous --> failed : reconcileWorkflowOutcome (failure/cancelled)
  failed --> [*]
```

### Enforced Publication Invariants

- **Scheduling eligibility (`canSchedulePublicationAttempt` / `validateSchedulePublicationAttempt`):** A new attempt may be created only when `providerConfigured === true` AND either `(state === 'published-locally' && latestAttemptNumber === 0)` or `(state === 'release-failed' && retryable === true)`. `rollback-needed`, `release-requested`, `release-acknowledged`, and `deployed` never auto-schedule another dispatch.
- **OCC Claim (`validateClaimPublicationAttempt`):** Claims only when `attempt.state === 'scheduled'` and `request.state === 'release-requested'`; otherwise returns `{ status: 'skipped' }`. Sets `state = 'dispatching'` and `claimedAt = now`.
- **Stale Lease Reconciliation (`validateStaleLeaseReconciliation`):**
  - Requires target binding (`request.targetEnvironment === expectedTarget === deploymentEnvironment`).
  - Requires `attempt.state === 'dispatching'` with `claimedAt !== undefined` and `request.state === 'release-requested'`.
  - Requires non-empty operator `authorizationRef` (`VALIDATION_ERROR`).
  - Requires `statusCheckedAt <= now`, `statusCheckedAt >= claimedAt + 5min` (`PUBLICATION_DISPATCH_LEASE_MS = 300_000`), and `now >= claimedAt + 5min` (`PRECONDITION_FAILED`).
  - Explicit `not-found` -> `release-failed` / `failed` (`retryable: true`, `failureCode: 'provider-run-not-found'`).
  - Explicit `unknown` -> `rollback-needed` / `ambiguous` (`retryable: false`, `failureCode: 'provider-status-unknown'`).
- **Scheduled Recovery (`validateRetryScheduledAttempt`):** Reschedules only an unclaimed `scheduled` attempt with target binding, `providerStatus === 'not-found'`, non-empty `authorizationRef`, and `attempt.createdAt <= statusCheckedAt <= now`.
- **Post-Smoke Receipt (`validateRecordPublicationReceipt`):**
  - The **only** transition to `deployed`. `deployed` is strictly monotonic.
  - Requires non-empty `authorizationRef`, `smokePassed === true`, valid 64-hex `requestKey`, matching `${requestKey}.*` `publicationAttemptId`, numeric `runId`, matching GitHub Actions `runUrl`, 40-64 hex `sha`, and target-bound `gitRef` (`production` -> `refs/heads/main`, `preview` -> `refs/heads/develop`).
  - Accepted for `acknowledged`, `dispatching`, or `ambiguous` attempts.
  - Strictly idempotent when an existing receipt matches every correlation field; any mismatch fails closed with `CONFLICT`.
- **Workflow Failure/Cancellation Outcome (`validateReconcileWorkflowOutcome`):**
  - Requires non-empty `authorizationRef`, correlation strings, and target-bound `gitRef`.
  - Once `deployed` or a receipt exists, only an exact correlation match is a `duplicate: true` no-op; any mismatch fails closed with `CONFLICT`.
  - Transitions eligible `acknowledged` / `dispatching` / `ambiguous` attempts to `failed` and the request to retryable `release-failed` (`failureCode: 'workflow-failure' | 'workflow-cancelled'`).

## 2. Lead Intake & Status Lifecycle (`leads`)

Closed states (`LeadStatus`): `new`, `reviewing`, `closed`.

```mermaid
stateDiagram-v2
  [*] --> new : validateLeadIntake (consent + rate limit)
  new --> reviewing : start triage
  new --> closed : direct close
  reviewing --> closed : close lead
  closed --> reviewing : reopen lead
```

- **Intake & Rate Limit (`validateLeadIntake` / `validateLeadIntakeRateLimit`):**
  - Requires non-empty trimmed `name`, valid `email`, non-empty `message`, and `consentToContact === true` (`VALIDATION_ERROR`).
  - Window: `15 minutes` (`LEAD_RATE_LIMIT_WINDOW_MS = 900_000`), max `3` submissions per email (`LEAD_RATE_LIMIT_MAX_PER_WINDOW = 3`). When `recentSubmissionCount >= maxPerWindow`, fails with `RATE_LIMITED`.
- **Status Transitions (`validateLeadStatusTransition`):**
  - Same-state updates are idempotent (`changed: false`).
  - Allowed transitions: `new -> reviewing`, `new -> closed`, `reviewing -> closed`, and reopening `closed -> reviewing`.
  - Returning a triaged lead to `new` (`reviewing -> new`, `closed -> new`) fails with `PRECONDITION_FAILED`.

## 3. Media Metadata Lifecycle (`mediaMetadata`)

Closed states (`MediaStatus`): `draft`, `published`, `archived`.
Writable providers (`WritableMediaStorageProvider`): `cloudflare-images`, `external` (`cloudflare-r2` is read-only legacy and rejected on upload).

```mermaid
stateDiagram-v2
  [*] --> draft : createMediaMetadata (writable provider only)
  draft --> published : publication-request selects item
  published --> draft : displaced by newly published sibling
  draft --> archived : archiveMedia
  published --> archived : archiveMedia (clears selectedForPublic)
  archived --> draft : selectMediaForPublic (restores before publish)
```

- **Writable Provider Guard (`assertWritableMediaStorageProvider`):** Rejects `cloudflare-r2` with `PRECONDITION_FAILED`; direct uploads only allow `cloudflare-images` or `external`.
- **`selectedForPublic` Exclusivity (`validateCreateMediaMetadata` / `validateSelectMediaForPublic`):** At most one media item per `contentId` may be marked `selectedForPublic` at any time. Selecting an item verifies ownership (`media.contentId === contentId`), computes `deselectSiblingIds` for every other public-selected sibling under that project, and restores `archived -> draft` if needed.
- **Archiving (`validateArchiveMedia`):** Verifies project ownership, clears `selectedForPublic` and `selectedForPublicAt`, and sets `status = 'archived'`.
- **Delete Preconditions (`validateDeleteMedia`):** Verifies item existence (`NOT_FOUND`) and project ownership (`PRECONDITION_FAILED`). Refuses deleting currently `published` or `selectedForPublic` media (`PRECONDITION_FAILED`) unless `allowPublishedDelete: true` is explicitly supplied by an operator path.

## 4. Case Study Evidence Status (`caseStudyMetadata.evidenceStatus`)

Closed states (`CaseStudyEvidenceStatus`): `missing`, `sanitized`, `published`.

```mermaid
stateDiagram-v2
  [*] --> missing
  missing --> sanitized : sanitize evidence
  sanitized --> published : publish evidence
  sanitized --> missing : retract evidence
  published --> sanitized : require re-sanitization
  published --> missing : remove evidence
```

- **Sanitization Gate (`validateCaseStudyEvidenceTransition`):** Jumping directly from `missing` to `published` is forbidden (`PRECONDITION_FAILED`); evidence must pass through `sanitized` first. Same-state updates are idempotent (`changed: false`).
