import { type Environment } from "@aohys/core/domain";

export interface DashboardRuntimeConfig {
  adminEmail: string;
  environment: Environment;
  convexUrl: string;
  betterAuthUrl: string;
  imagesAccountHash?: string;
  posthogKey?: string;
}

declare global {
  interface Window {
    __AOHYS_DASHBOARD__?: DashboardRuntimeConfig;
  }
}

const isLocalDevAuth = import.meta.env.VITE_LOCAL_DEV_AUTH === "true";
const fallbackBetterAuthUrl =
  import.meta.env.VITE_BETTER_AUTH_URL?.trim() ||
  (isLocalDevAuth ? import.meta.env.VITE_LOCAL_AUTH_URL?.trim() : undefined) ||
  "http://localhost:4321";

const fallbackRuntimeConfig: DashboardRuntimeConfig = {
  adminEmail: isLocalDevAuth ? "admin@aohys.local" : "local@aohys.com",
  environment: "local",
  convexUrl: import.meta.env.VITE_CONVEX_URL ?? "http://127.0.0.1:3210",
  betterAuthUrl: fallbackBetterAuthUrl,
  imagesAccountHash:
    import.meta.env.VITE_CLOUDFLARE_IMAGES_ACCOUNT_HASH || undefined,
  posthogKey: import.meta.env.VITE_PUBLIC_POSTHOG_KEY || undefined,
};

export const dashboardRuntimeConfig =
  typeof window === "undefined"
    ? fallbackRuntimeConfig
    : (window.__AOHYS_DASHBOARD__ ?? fallbackRuntimeConfig);
