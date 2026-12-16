import { PAGES_DEV_SUFFIX } from "@aohys/core/release-targets";
import { assertAdminSession } from "@aohys/domain";
import { runBoundaryEffect } from "@aohys/effect-convex";
import { parseTrustedOrigins } from "@aohys/environment";
import { createClient, type GenericCtx } from "@convex-dev/better-auth";
import { convex, crossDomain } from "@convex-dev/better-auth/plugins";
import { betterAuth, type BetterAuthOptions } from "better-auth/minimal";
import { components } from "./_generated/api.js";
import type { DataModel } from "./_generated/dataModel.js";
import { betterAuthConfig } from "./auth.config.js";

export const authComponent = createClient<DataModel>(components.betterAuth);

export interface AdminUser {
  readonly _id: string;
  readonly email: string;
  readonly name: string;
}

export const createAuth = (ctx: GenericCtx<DataModel>) => {
  const siteUrl = requireEnvironmentValue("PUBLIC_SITE_URL");
  const authBaseUrl = requireEnvironmentValue("BETTER_AUTH_URL");

  return betterAuth({
    appName: "AOHYS",
    baseURL: createBetterAuthBaseUrl(
      authBaseUrl,
      siteUrl,
      process.env.AOHYS_ENV,
    ),
    secret: requireEnvironmentValue("BETTER_AUTH_SECRET"),
    trustedOrigins: parseTrustedOrigins(
      process.env.BETTER_AUTH_TRUSTED_ORIGINS,
    ),
    database: authComponent.adapter(ctx),
    socialProviders: {
      google: {
        clientId: requireEnvironmentValue("GOOGLE_CLIENT_ID"),
        clientSecret: requireEnvironmentValue("GOOGLE_CLIENT_SECRET"),
      },
    },
    rateLimit: {
      storage: "database",
    },
    advanced: {
      useSecureCookies: siteUrl.startsWith("https://"),
      trustedProxyHeaders: true,
    },
    plugins: [
      crossDomain({ siteUrl }),
      convex({ authConfig: betterAuthConfig }),
    ],
  } satisfies BetterAuthOptions);
};

export async function requireAdmin(
  ctx: GenericCtx<DataModel>,
): Promise<AdminUser> {
  const isLocalDevAuth =
    process.env.AOHYS_ENV === "local" &&
    process.env.AOHYS_LOCAL_DEV_AUTH === "true";
  const localAuthUrl = process.env.AOHYS_LOCAL_AUTH_URL?.trim();

  let candidate: {
    readonly _id: string;
    readonly email?: string | null;
    readonly name?: string | null;
  } | null = null;

  // Local dev RS256 OIDC path: strictly gated to AOHYS_ENV=local +
  // AOHYS_LOCAL_DEV_AUTH=true and still enforced through assertAdminSession
  // against ADMIN_EMAIL so disallowed local personas fail closed with FORBIDDEN.
  if (isLocalDevAuth) {
    const identity = await ctx.auth.getUserIdentity();
    if (
      identity &&
      localAuthUrl &&
      identity.issuer === localAuthUrl &&
      typeof identity.email === "string"
    ) {
      candidate = {
        _id: identity.subject,
        email: identity.email,
        name: identity.name ?? "Local User",
      };
    } else {
      const authUser = await authComponent.safeGetAuthUser(ctx);
      if (authUser) {
        candidate = {
          _id: String(authUser._id),
          email: authUser.email,
          name: authUser.name,
        };
      } else if (identity && typeof identity.email === "string") {
        candidate = {
          _id: identity.subject,
          email: identity.email,
          name: identity.name ?? "Local User",
        };
      }
    }
  } else {
    const authUser = await authComponent.safeGetAuthUser(ctx);
    if (authUser) {
      candidate = {
        _id: String(authUser._id),
        email: authUser.email,
        name: authUser.name,
      };
    }
  }

  const verified = await runBoundaryEffect(
    assertAdminSession(
      candidate
        ? {
            id: candidate._id,
            email: candidate.email ?? null,
            name: candidate.name ?? null,
          }
        : null,
      process.env.ADMIN_EMAIL,
    ),
    { mode: "transaction" },
  );

  return {
    _id: verified.id,
    email: verified.email,
    name: verified.name ?? candidate?.name ?? "Admin",
  };
}

export function createBetterAuthBaseUrl(
  authBaseUrl: string,
  siteUrl: string,
  environment: string | undefined,
): Exclude<BetterAuthOptions["baseURL"], undefined> {
  if (environment !== "preview" && environment !== "local") {
    return authBaseUrl;
  }

  return {
    allowedHosts: uniqueStrings(
      [
        hostnameFromUrl(authBaseUrl),
        hostnameFromUrl(siteUrl),
        "localhost",
        "127.0.0.1",
        `*${PAGES_DEV_SUFFIX}`,
      ].filter(isDefinedString),
    ),
    fallback: authBaseUrl,
    protocol: "auto",
  };
}

function requireEnvironmentValue(name: string): string {
  const value = process.env[name];

  if (!value) {
    throw new Error(`${name} is required for Better Auth.`);
  }

  return value;
}

function hostnameFromUrl(value: string): string | undefined {
  try {
    return new URL(value).hostname;
  } catch {
    return undefined;
  }
}

function uniqueStrings(values: string[]): string[] {
  return Array.from(new Set(values));
}

function isDefinedString(value: string | undefined): value is string {
  return typeof value === "string";
}
