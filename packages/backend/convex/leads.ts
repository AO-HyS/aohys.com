import {
  LEAD_RATE_LIMIT_MAX_PER_WINDOW,
  LEAD_RATE_LIMIT_WINDOW_MS,
  notFoundError,
  validateLeadIntakeRateLimit,
  validateLeadStatusTransition,
} from "@aohys/domain";
import { runBoundaryEffect } from "@aohys/effect-convex";
import {
  paginationOptsValidator,
  paginationResultValidator,
} from "convex/server";
import { v } from "convex/values";
import { Effect } from "effect";
import type { Doc } from "./_generated/dataModel.js";
import { internalMutation } from "./_generated/server.js";
import { adminMutation, adminQuery } from "./lib/functions.js";
import {
  leadIntentValidator,
  leadStatusValidator,
  localeValidator,
  preferredContactPathValidator,
} from "./lib/validators.js";

const dashboardLeadValidator = v.object({
  id: v.id("leads"),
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
  createdAt: v.number(),
  updatedAt: v.number(),
});

export const createFromContact = internalMutation({
  args: {
    name: v.string(),
    email: v.string(),
    company: v.optional(v.string()),
    phone: v.optional(v.string()),
    preferredContactPath: preferredContactPathValidator,
    consentToContact: v.literal(true),
    intent: leadIntentValidator,
    message: v.string(),
    sourcePath: v.string(),
    locale: localeValidator,
    referrer: v.optional(v.string()),
    status: v.literal("new"),
    spamSignals: v.object({
      elapsedMs: v.optional(v.number()),
    }),
    createdAt: v.number(),
    updatedAt: v.number(),
  },
  returns: v.object({
    leadId: v.id("leads"),
  }),
  handler: async (ctx, args) => {
    const recentSubmissions = await ctx.db
      .query("leads")
      .withIndex("by_email_and_created_at", (query) =>
        query
          .eq("email", args.email)
          .gte("createdAt", args.createdAt - LEAD_RATE_LIMIT_WINDOW_MS),
      )
      .take(LEAD_RATE_LIMIT_MAX_PER_WINDOW);

    await runBoundaryEffect(
      validateLeadIntakeRateLimit({
        recentSubmissionCount: recentSubmissions.length,
      }),
      { mode: "transaction" },
    );

    const leadId = await ctx.db.insert("leads", args);

    return { leadId };
  },
});

export const listForDashboard = adminQuery({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(dashboardLeadValidator),
  handler: async (ctx, args) => {
    const result = await ctx.db
      .query("leads")
      .withIndex("by_created_at")
      .order("desc")
      .paginate({
        ...args.paginationOpts,
        maximumRowsRead: Math.min(
          args.paginationOpts.maximumRowsRead ?? 100,
          100,
        ),
        maximumBytesRead: Math.min(
          args.paginationOpts.maximumBytesRead ?? 1_000_000,
          1_000_000,
        ),
      });

    return {
      ...result,
      page: result.page.map(toDashboardLead),
    };
  },
});

function toDashboardLead(lead: Doc<"leads">) {
  return {
    id: lead._id,
    name: lead.name,
    email: lead.email,
    ...(lead.company ? { company: lead.company } : {}),
    ...(lead.phone ? { phone: lead.phone } : {}),
    ...(lead.preferredContactPath
      ? { preferredContactPath: lead.preferredContactPath }
      : {}),
    ...(lead.consentToContact !== undefined
      ? { consentToContact: lead.consentToContact }
      : {}),
    intent: lead.intent,
    message: lead.message,
    sourcePath: lead.sourcePath,
    locale: lead.locale,
    ...(lead.referrer ? { referrer: lead.referrer } : {}),
    status: lead.status,
    createdAt: lead.createdAt,
    updatedAt: lead.updatedAt,
  };
}

export const updateStatus = adminMutation({
  args: {
    leadId: v.id("leads"),
    status: leadStatusValidator,
  },
  returns: v.object({
    leadId: v.id("leads"),
    status: leadStatusValidator,
    updatedAt: v.number(),
  }),
  handler: async (ctx, args) => {
    const existingLead = await ctx.db.get("leads", args.leadId);

    const transition = await runBoundaryEffect(
      existingLead
        ? validateLeadStatusTransition(existingLead.status, args.status)
        : Effect.fail(notFoundError("Lead not found.")),
      { mode: "transaction" },
    );

    const updatedAt = Date.now();
    await ctx.db.patch("leads", args.leadId, {
      status: transition.status,
      updatedAt,
    });

    return {
      leadId: args.leadId,
      status: transition.status,
      updatedAt,
    };
  },
});
