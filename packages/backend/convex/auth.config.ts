import { getAuthConfigProvider } from "@convex-dev/better-auth/auth-config";
import type { AuthConfig } from "convex/server";

export const LOCAL_DEV_OIDC_APPLICATION_ID = "aohys-local-dev" as const;

export const betterAuthConfig = {
  providers: [getAuthConfigProvider()],
} satisfies AuthConfig;

const localDevAuthProviders: AuthConfig["providers"] =
  process.env.AOHYS_ENV === "local" &&
  process.env.AOHYS_LOCAL_DEV_AUTH === "true" &&
  process.env.AOHYS_LOCAL_AUTH_URL?.trim()
    ? [
        {
          domain: process.env.AOHYS_LOCAL_AUTH_URL.trim(),
          applicationID: LOCAL_DEV_OIDC_APPLICATION_ID,
        },
      ]
    : [];

export default {
  providers: [...betterAuthConfig.providers, ...localDevAuthProviders],
} satisfies AuthConfig;
