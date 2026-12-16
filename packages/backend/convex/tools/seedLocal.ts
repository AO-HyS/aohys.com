import { runBoundaryEffect } from "@aohys/effect-convex";
import { v } from "convex/values";
import type { TableNames } from "../_generated/dataModel.js";
import { internalMutation, type MutationCtx } from "../_generated/server.js";
import { assertLocalToolEnvironment } from "../lib/boundary.js";
import {
  auditActorKindValidator,
  auditOutcomeValidator,
  caseStudyEvidenceStatusValidator,
  caseStudyStatusValidator,
  environmentValidator,
  leadIntentValidator,
  leadStatusValidator,
  localeValidator,
  mediaStatusValidator,
  mediaStorageProviderValidator,
  mediaUsageValidator,
  operatorCredentialValidator,
  preferredContactPathValidator,
  publicationAttemptStateValidator,
  publicationRequestStateValidator,
  publicationScopeValidator,
  releaseEnvironmentValidator,
  siteSettingClassificationValidator,
} from "../lib/validators.js";

const AOHYS_SEED_TABLES: readonly TableNames[] = [
  "publicationReceipts",
  "publicationAttempts",
  "publicationRequests",
  "auditEvents",
  "leads",
  "mediaMetadata",
  "siteSettings",
  "caseStudyMetadata",
  "projectDrafts",
  "resumeDrafts",
  "resumeVersions",
];

const CLEAR_BATCH_SIZE = 500;

async function clearTable(ctx: MutationCtx, table: TableNames): Promise<void> {
  for (;;) {
    const rows = await ctx.db.query(table).take(CLEAR_BATCH_SIZE);
    if (rows.length === 0) break;
    await Promise.all(rows.map((row) => ctx.db.delete(table, row._id)));
    if (rows.length < CLEAR_BATCH_SIZE) break;
  }
}

export const seedAll = internalMutation({
  args: {
    reset: v.optional(v.boolean()),
    seedVersion: v.string(),
    caseStudyMetadata: v.array(
      v.object({
        contentId: v.string(),
        status: caseStudyStatusValidator,
        evidenceStatus: caseStudyEvidenceStatusValidator,
        updatedAt: v.number(),
      }),
    ),
    projectDrafts: v.array(
      v.object({
        contentId: v.string(),
        locale: localeValidator,
        localizedSlug: v.optional(v.string()),
        title: v.string(),
        summary: v.string(),
        seoDescription: v.string(),
        projectUrl: v.optional(v.string()),
        ctaLabel: v.string(),
        ctaHref: v.string(),
        achievements: v.string(),
        structureNotes: v.string(),
        updatedAt: v.number(),
        publishedAt: v.optional(v.number()),
      }),
    ),
    leads: v.array(
      v.object({
        name: v.string(),
        email: v.string(),
        company: v.optional(v.string()),
        phone: v.optional(v.string()),
        preferredContactPath: v.optional(preferredContactPathValidator),
        consentToContact: v.optional(v.boolean()),
        intent: leadIntentValidator,
        message: v.string(),
        sourcePath: v.string(),
        locale: localeValidator,
        referrer: v.optional(v.string()),
        status: leadStatusValidator,
        spamSignals: v.optional(
          v.object({
            elapsedMs: v.optional(v.number()),
          }),
        ),
        createdAt: v.number(),
        updatedAt: v.number(),
      }),
    ),
    resumeDrafts: v.array(
      v.object({
        locale: localeValidator,
        contentJson: v.string(),
        updatedAt: v.number(),
        publishedAt: v.optional(v.number()),
      }),
    ),
    resumeVersions: v.array(
      v.object({
        locale: localeValidator,
        version: v.string(),
        pdfPath: v.string(),
        isPublished: v.boolean(),
        createdAt: v.number(),
        publishedAt: v.optional(v.number()),
      }),
    ),
    mediaMetadata: v.array(
      v.object({
        storageProvider: mediaStorageProviderValidator,
        storageKey: v.string(),
        publicUrl: v.optional(v.string()),
        altText: v.string(),
        contentId: v.optional(v.string()),
        usage: mediaUsageValidator,
        status: mediaStatusValidator,
        locale: v.optional(localeValidator),
        selectedForPublic: v.optional(v.boolean()),
        selectedForPublicAt: v.optional(v.number()),
        createdAt: v.number(),
        updatedAt: v.number(),
      }),
    ),
    siteSettings: v.array(
      v.object({
        key: v.string(),
        environment: environmentValidator,
        value: v.string(),
        classification: siteSettingClassificationValidator,
        updatedAt: v.number(),
      }),
    ),
    publication: v.object({
      request: v.object({
        requestKey: v.string(),
        sourceRevision: v.string(),
        scope: publicationScopeValidator,
        contentId: v.optional(v.string()),
        locale: v.optional(localeValidator),
        targetEnvironment: releaseEnvironmentValidator,
        requestedBy: v.string(),
        state: publicationRequestStateValidator,
        retryable: v.optional(v.boolean()),
        latestAttemptNumber: v.number(),
        publishedAt: v.number(),
        projectDraftsPublished: v.number(),
        resumeDraftsPublished: v.number(),
        mediaPublished: v.number(),
        createdAt: v.number(),
        updatedAt: v.number(),
      }),
      attempt: v.object({
        publicationAttemptId: v.string(),
        attemptNumber: v.number(),
        state: publicationAttemptStateValidator,
        retryable: v.boolean(),
        claimedAt: v.optional(v.number()),
        providerRunId: v.optional(v.string()),
        providerRunUrl: v.optional(v.string()),
        providerGitRef: v.optional(v.string()),
        providerReleaseSha: v.optional(v.string()),
        createdAt: v.number(),
        updatedAt: v.number(),
      }),
      receipt: v.object({
        publicationAttemptId: v.string(),
        requestKey: v.string(),
        targetEnvironment: releaseEnvironmentValidator,
        gitRef: v.optional(v.string()),
        runId: v.string(),
        runUrl: v.string(),
        sha: v.string(),
        smokePassed: v.literal(true),
        receivedAt: v.number(),
      }),
    }),
    auditEvents: v.array(
      v.object({
        actorKind: auditActorKindValidator,
        actorId: v.optional(v.string()),
        actorEmail: v.optional(v.string()),
        deployment: v.optional(v.string()),
        credential: v.optional(operatorCredentialValidator),
        authorizationRef: v.optional(v.string()),
        operatorLabel: v.optional(v.string()),
        causedBy: v.optional(v.string()),
        verb: v.string(),
        target: v.record(v.string(), v.string()),
        outcome: auditOutcomeValidator,
        correlationId: v.optional(v.string()),
        at: v.number(),
      }),
    ),
  },
  returns: v.object({
    seedVersion: v.string(),
    reset: v.boolean(),
    counts: v.object({
      caseStudyMetadata: v.number(),
      projectDrafts: v.number(),
      leads: v.number(),
      resumeDrafts: v.number(),
      resumeVersions: v.number(),
      mediaMetadata: v.number(),
      siteSettings: v.number(),
      publicationRequests: v.number(),
      publicationAttempts: v.number(),
      publicationReceipts: v.number(),
      auditEvents: v.number(),
    }),
  }),
  handler: async (ctx, args) => {
    await runBoundaryEffect(assertLocalToolEnvironment(), {
      mode: "transaction",
    });

    const reset = args.reset === true;
    if (reset) {
      for (const table of AOHYS_SEED_TABLES) {
        await clearTable(ctx, table);
      }
    }

    let caseStudyCount = 0;
    for (const item of args.caseStudyMetadata) {
      if (!reset) {
        const existing = await ctx.db
          .query("caseStudyMetadata")
          .withIndex("by_content_id", (query) =>
            query.eq("contentId", item.contentId),
          )
          .first();
        if (existing) continue;
      }
      await ctx.db.insert("caseStudyMetadata", item);
      caseStudyCount += 1;
    }

    let projectDraftCount = 0;
    for (const draft of args.projectDrafts) {
      if (!reset) {
        const existing = await ctx.db
          .query("projectDrafts")
          .withIndex("by_content_id_and_locale", (query) =>
            query.eq("contentId", draft.contentId).eq("locale", draft.locale),
          )
          .first();
        if (existing) continue;
      }
      await ctx.db.insert("projectDrafts", draft);
      projectDraftCount += 1;
    }

    let leadCount = 0;
    for (const lead of args.leads) {
      if (!reset) {
        const existing = await ctx.db
          .query("leads")
          .withIndex("by_email_and_created_at", (query) =>
            query.eq("email", lead.email).eq("createdAt", lead.createdAt),
          )
          .first();
        if (existing) continue;
      }
      await ctx.db.insert("leads", lead);
      leadCount += 1;
    }

    let resumeDraftCount = 0;
    for (const draft of args.resumeDrafts) {
      if (!reset) {
        const existing = await ctx.db
          .query("resumeDrafts")
          .withIndex("by_locale", (query) => query.eq("locale", draft.locale))
          .first();
        if (existing) continue;
      }
      await ctx.db.insert("resumeDrafts", draft);
      resumeDraftCount += 1;
    }

    let resumeVersionCount = 0;
    for (const version of args.resumeVersions) {
      if (!reset) {
        const existing = await ctx.db
          .query("resumeVersions")
          .withIndex("by_locale_and_created_at", (query) =>
            query
              .eq("locale", version.locale)
              .eq("createdAt", version.createdAt),
          )
          .first();
        if (existing) continue;
      }
      await ctx.db.insert("resumeVersions", version);
      resumeVersionCount += 1;
    }

    let mediaCount = 0;
    for (const media of args.mediaMetadata) {
      if (!reset) {
        const existing = await ctx.db
          .query("mediaMetadata")
          .withIndex("by_content_id_and_usage", (query) =>
            query.eq("contentId", media.contentId).eq("usage", media.usage),
          )
          .take(50);
        if (existing.some((row) => row.storageKey === media.storageKey)) {
          continue;
        }
      }
      await ctx.db.insert("mediaMetadata", media);
      mediaCount += 1;
    }

    let settingCount = 0;
    for (const setting of args.siteSettings) {
      if (!reset) {
        const existing = await ctx.db
          .query("siteSettings")
          .withIndex("by_environment_and_key", (query) =>
            query.eq("environment", setting.environment).eq("key", setting.key),
          )
          .first();
        if (existing) continue;
      }
      await ctx.db.insert("siteSettings", setting);
      settingCount += 1;
    }

    let publicationRequestCount = 0;
    let publicationAttemptCount = 0;
    let publicationReceiptCount = 0;

    const existingRequest = reset
      ? null
      : await ctx.db
          .query("publicationRequests")
          .withIndex("by_request_key", (query) =>
            query.eq("requestKey", args.publication.request.requestKey),
          )
          .unique();

    const requestId = existingRequest
      ? existingRequest._id
      : await ctx.db.insert("publicationRequests", args.publication.request);
    if (!existingRequest) {
      publicationRequestCount = 1;
    }

    const existingAttempt = reset
      ? null
      : await ctx.db
          .query("publicationAttempts")
          .withIndex("by_publication_attempt_id", (query) =>
            query.eq(
              "publicationAttemptId",
              args.publication.attempt.publicationAttemptId,
            ),
          )
          .unique();

    const attemptId = existingAttempt
      ? existingAttempt._id
      : await ctx.db.insert("publicationAttempts", {
          ...args.publication.attempt,
          requestId,
        });
    if (!existingAttempt) {
      publicationAttemptCount = 1;
    }

    const existingReceipt = reset
      ? null
      : await ctx.db
          .query("publicationReceipts")
          .withIndex("by_publication_attempt_id", (query) =>
            query.eq(
              "publicationAttemptId",
              args.publication.receipt.publicationAttemptId,
            ),
          )
          .unique();

    if (!existingReceipt) {
      await ctx.db.insert("publicationReceipts", {
        ...args.publication.receipt,
        requestId,
        attemptId,
      });
      publicationReceiptCount = 1;
    }

    let auditEventCount = 0;
    for (const event of args.auditEvents) {
      if (!reset && event.correlationId) {
        const existing = await ctx.db
          .query("auditEvents")
          .withIndex("by_correlation_id", (query) =>
            query.eq("correlationId", event.correlationId),
          )
          .take(20);
        if (
          existing.some((row) => row.verb === event.verb && row.at === event.at)
        ) {
          continue;
        }
      }
      await ctx.db.insert("auditEvents", event);
      auditEventCount += 1;
    }

    return {
      seedVersion: args.seedVersion,
      reset,
      counts: {
        caseStudyMetadata: caseStudyCount,
        projectDrafts: projectDraftCount,
        leads: leadCount,
        resumeDrafts: resumeDraftCount,
        resumeVersions: resumeVersionCount,
        mediaMetadata: mediaCount,
        siteSettings: settingCount,
        publicationRequests: publicationRequestCount,
        publicationAttempts: publicationAttemptCount,
        publicationReceipts: publicationReceiptCount,
        auditEvents: auditEventCount,
      },
    };
  },
});
