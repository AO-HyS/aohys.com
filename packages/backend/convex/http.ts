import { postHogIngestHost } from "@aohys/core/release-targets";
import { validationError, type Environment } from "@aohys/domain";
import { runHttpBoundaryEffect } from "@aohys/effect-convex";
import {
  getVariableNamesForDestination,
  parseTrustedOrigins,
} from "@aohys/environment";
import { httpRouter } from "convex/server";
import { Effect } from "effect";
import {
  resolveContactEnvironment,
  shouldCaptureContactIntakeFailure,
} from "../src/contact-environment.js";
import {
  buildContactIntakeTelemetryEvent,
  buildPublicContactError,
  parseContactInput,
} from "../src/contact-http.js";
import {
  captureLeadAnalyticsWithPostHog,
  sendLeadNotificationWithResend,
} from "../src/contact-providers.js";
import {
  submitContactLead,
  type ContactLeadInput,
  type PreparedContactLead,
} from "../src/contact-workflow.js";
import { internal } from "./_generated/api.js";
import { httpAction } from "./_generated/server.js";
import { authComponent, createAuth } from "./auth.js";

const http = httpRouter();

authComponent.registerRoutesLazy(http, createAuth, {
  basePath: "/api/auth",
  cors: true,
  trustedOrigins: () =>
    parseTrustedOrigins(process.env.BETTER_AUTH_TRUSTED_ORIGINS),
});

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function jsonResponse(
  body: Record<string, unknown>,
  init: ResponseInit = {},
): Response {
  return new Response(JSON.stringify(body), {
    ...init,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
      ...(init.headers as Record<string, string> | undefined),
    },
  });
}

function getContactEnvironmentValues(): Record<string, string | undefined> {
  return Object.fromEntries(
    getVariableNamesForDestination("convex-runtime").map((name) => [
      name,
      process.env[name],
    ]),
  );
}

function getContactEnvironment(): Environment {
  return resolveContactEnvironment(process.env.AOHYS_ENV);
}

async function captureContactIntakeFailure(
  input: Partial<ContactLeadInput> | undefined,
  publicError: ReturnType<typeof buildPublicContactError>,
  error: unknown,
): Promise<void> {
  const apiKey = process.env.PUBLIC_POSTHOG_KEY?.trim();
  const environment = getContactEnvironment();

  if (!apiKey || !shouldCaptureContactIntakeFailure(environment, apiKey)) {
    return;
  }

  try {
    await captureLeadAnalyticsWithPostHog(
      buildContactIntakeTelemetryEvent({
        environment,
        ...(input ? { input } : {}),
        publicError,
        error,
        ...(process.env.PUBLIC_RELEASE_SHA
          ? { releaseSha: process.env.PUBLIC_RELEASE_SHA }
          : {}),
      }),
      {
        apiKey,
        host: postHogIngestHost(requiredSiteUrl()),
      },
    );
  } catch {
    // Intake failure telemetry is best-effort and must not change the public response.
  }
}

type ContactHttpFailure =
  | {
      readonly stage: "parse";
      readonly cause: unknown;
      readonly domainError: ReturnType<typeof validationError>;
    }
  | {
      readonly stage: "submit";
      readonly input: ContactLeadInput;
      readonly cause: unknown;
    };

type ContactHttpOutcome = {
  readonly status: number;
  readonly body: Record<string, unknown>;
};

http.route({
  path: "/contact",
  method: "OPTIONS",
  handler: httpAction(async () => new Response(null, { headers: corsHeaders })),
});

http.route({
  path: "/contact",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const program: Effect.Effect<ContactHttpOutcome, never, never> =
      Effect.tryPromise({
        try: () => parseContactInput(request),
        catch: (cause): ContactHttpFailure => ({
          stage: "parse",
          cause,
          domainError: validationError("Invalid contact payload."),
        }),
      }).pipe(
        Effect.flatMap((input) =>
          Effect.tryPromise({
            try: () =>
              submitContactLead(input, {
                environment: getContactEnvironment(),
                values: getContactEnvironmentValues(),
                adapters: {
                  persistLead: async (lead: PreparedContactLead) =>
                    ctx.runMutation(internal.leads.createFromContact, lead),
                  sendNotification: async (notification) =>
                    sendLeadNotificationWithResend(notification, {
                      apiKey: process.env.RESEND_API_KEY ?? "",
                    }),
                  captureAnalyticsEvent: async (event) =>
                    captureLeadAnalyticsWithPostHog(event, {
                      apiKey: process.env.PUBLIC_POSTHOG_KEY ?? "",
                      host: postHogIngestHost(requiredSiteUrl()),
                    }),
                },
              }),
            catch: (cause): ContactHttpFailure => ({
              stage: "submit",
              input,
              cause,
            }),
          }),
        ),
        Effect.map(
          (result): ContactHttpOutcome => ({
            status: 200,
            body: { ok: true, ...result },
          }),
        ),
        Effect.catch((failure: ContactHttpFailure) => {
          const publicError = buildPublicContactError(
            failure.stage === "parse" ? failure.domainError : failure.cause,
          );
          return Effect.promise(() =>
            captureContactIntakeFailure(
              failure.stage === "submit" ? failure.input : undefined,
              publicError,
              failure.cause,
            ),
          ).pipe(
            Effect.as({
              status: publicError.status,
              body: publicError.body,
            } satisfies ContactHttpOutcome),
          );
        }),
      );

    return await runHttpBoundaryEffect(program, {
      headers: corsHeaders,
      onSuccess: ({ status, body }) => jsonResponse(body, { status }),
    });
  }),
});

// PostHog ingest goes through the public site of this deployment.
function requiredSiteUrl(): string {
  const siteUrl = process.env.PUBLIC_SITE_URL?.trim();
  if (!siteUrl) throw new Error("PUBLIC_SITE_URL is required for analytics.");
  return siteUrl;
}

export default http;
