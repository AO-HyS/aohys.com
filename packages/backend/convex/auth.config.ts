import { getAuthConfigProvider } from "@convex-dev/better-auth/auth-config";
import type { AuthConfig } from "convex/server";

const localAuthUrl = process.env.AOHYS_LOCAL_AUTH_URL?.trim();
const localDevAuthProviders: AuthConfig["providers"] =
  process.env.AOHYS_ENV === "local" &&
  process.env.AOHYS_LOCAL_DEV_AUTH === "true" &&
  localAuthUrl
    ? [{ domain: localAuthUrl, applicationID: "convex" }]
    : [];

export default {
  providers: [getAuthConfigProvider(), ...localDevAuthProviders],
} satisfies AuthConfig;
