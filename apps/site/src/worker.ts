import { type Environment } from "@aohys/core/domain";
import { parseAdminAllowlist } from "@aohys/environment";
import { type AuthProxyEnvironment, proxyAuthRequest } from "./auth-proxy.js";
import {
  type CspReportEnvironment,
  handleCspReportRequest,
} from "./csp-reporting.js";
import {
  type DashboardAccessEnvironment,
  type DashboardFetch,
  safeHandleDashboardRequest,
} from "./dashboard-access.js";
import {
  type PostHogProxyEnvironment,
  handlePostHogProxyRequest,
} from "./posthog-proxy.js";
import {
  capturePostHogServerEvent,
  type PostHogServerEnvironment,
} from "./posthog-server.js";
import {
  BASE_SECURITY_HEADERS,
  PRIVATE_NO_STORE_HEADERS,
} from "./security-headers.js";

export interface Fetcher {
  fetch(input: Request | string | URL, init?: RequestInit): Promise<Response>;
}

export interface WorkerExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

export interface WorkerEnv {
  ASSETS: Fetcher;
  DASHBOARD?: Fetcher;
  AOHYS_ENV?: string;
  PUBLIC_SITE_URL?: string;
  CONVEX_URL?: string;
  CONVEX_SITE_URL?: string;
  BETTER_AUTH_URL?: string;
  BETTER_AUTH_TRUSTED_ORIGINS?: string;
  ADMIN_EMAIL?: string;
  PUBLIC_POSTHOG_KEY?: string;
  PUBLIC_RELEASE_SHA?: string;
  CLOUDFLARE_IMAGES_ACCOUNT_HASH?: string;
  AOHYS_LOCAL_DEV_AUTH?: string;
  AOHYS_LOCAL_AUTH_URL?: string;
}

const FALLBACK_PRIVATE_HTML_HEADERS = {
  "cache-control": "no-store",
  "content-type": "text/html; charset=utf-8",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "x-robots-tag": "noindex, nofollow",
} as const;

const AUTH_PROXY_FALLBACK_HEADERS = {
  "cache-control": "no-store",
  "content-type": "application/json; charset=utf-8",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-content-type-options": "nosniff",
} as const;

const FALLBACK_PRIVATE_NO_STORE_HEADERS = {
  "cache-control": "no-store",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "x-robots-tag": "noindex, nofollow",
} as const;

const NULL_BODY_STATUSES = new Set([101, 204, 205, 304]);
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

function parseEnvironmentName(
  value: string | undefined,
): Environment | undefined {
  return value === "local" || value === "preview" || value === "production"
    ? value
    : undefined;
}

function normalizeDashboardPath(pathname: string): string {
  const normalized =
    pathname.endsWith("/") && pathname !== "/"
      ? pathname.slice(0, -1)
      : pathname;
  return normalized || "/dashboard";
}

function toDashboardEnv(
  env: WorkerEnv,
): Partial<DashboardAccessEnvironment> & Record<string, string | undefined> {
  const parsedEnv = parseEnvironmentName(env.AOHYS_ENV);
  const result: Partial<DashboardAccessEnvironment> &
    Record<string, string | undefined> = {};

  if (parsedEnv !== undefined) result.AOHYS_ENV = parsedEnv;
  if (env.PUBLIC_SITE_URL !== undefined)
    result.PUBLIC_SITE_URL = env.PUBLIC_SITE_URL;
  if (env.CONVEX_URL !== undefined) result.CONVEX_URL = env.CONVEX_URL;
  if (env.CONVEX_SITE_URL !== undefined)
    result.CONVEX_SITE_URL = env.CONVEX_SITE_URL;
  if (env.BETTER_AUTH_URL !== undefined)
    result.BETTER_AUTH_URL = env.BETTER_AUTH_URL;
  if (env.BETTER_AUTH_TRUSTED_ORIGINS !== undefined) {
    result.BETTER_AUTH_TRUSTED_ORIGINS = env.BETTER_AUTH_TRUSTED_ORIGINS;
  }
  if (env.ADMIN_EMAIL !== undefined) result.ADMIN_EMAIL = env.ADMIN_EMAIL;
  if (env.PUBLIC_POSTHOG_KEY !== undefined && parsedEnv === "production") {
    result.PUBLIC_POSTHOG_KEY = env.PUBLIC_POSTHOG_KEY;
  }
  if (env.PUBLIC_RELEASE_SHA !== undefined) {
    result.PUBLIC_RELEASE_SHA = env.PUBLIC_RELEASE_SHA;
  }
  if (env.CLOUDFLARE_IMAGES_ACCOUNT_HASH !== undefined) {
    result.CLOUDFLARE_IMAGES_ACCOUNT_HASH = env.CLOUDFLARE_IMAGES_ACCOUNT_HASH;
  }

  return result;
}

function toAuthProxyEnv(env: WorkerEnv): AuthProxyEnvironment {
  return env.CONVEX_SITE_URL !== undefined
    ? { CONVEX_SITE_URL: env.CONVEX_SITE_URL }
    : {};
}

function toPostHogProxyEnv(env: WorkerEnv): PostHogProxyEnvironment {
  return env.AOHYS_ENV !== undefined ? { AOHYS_ENV: env.AOHYS_ENV } : {};
}

function toPostHogServerEnv(env: WorkerEnv): PostHogServerEnvironment {
  const result: PostHogServerEnvironment = {};
  if (env.AOHYS_ENV !== undefined) result.AOHYS_ENV = env.AOHYS_ENV;
  if (env.PUBLIC_SITE_URL !== undefined)
    result.PUBLIC_SITE_URL = env.PUBLIC_SITE_URL;
  if (env.PUBLIC_POSTHOG_KEY !== undefined && env.AOHYS_ENV === "production") {
    result.PUBLIC_POSTHOG_KEY = env.PUBLIC_POSTHOG_KEY;
  }
  if (env.PUBLIC_RELEASE_SHA !== undefined) {
    result.PUBLIC_RELEASE_SHA = env.PUBLIC_RELEASE_SHA;
  }
  return result;
}

function toCspReportEnv(env: WorkerEnv): CspReportEnvironment {
  return toPostHogServerEnv(env);
}

function isLocalDevAuthEnabled(url: URL, env: WorkerEnv): boolean {
  if (env.AOHYS_ENV !== "local") return false;
  if (!LOOPBACK_HOSTS.has(url.hostname)) return false;
  const flag = env.AOHYS_LOCAL_DEV_AUTH?.trim().toLowerCase();
  return flag === "true" || flag === "1";
}

function resolveLocalAuthOrigin(url: URL, env: WorkerEnv): string | undefined {
  if (!isLocalDevAuthEnabled(url, env)) return undefined;
  const raw = env.AOHYS_LOCAL_AUTH_URL?.trim();
  if (!raw) return undefined;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "http:" && LOOPBACK_HOSTS.has(parsed.hostname)) {
      return parsed.origin;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function unavailableDashboardHtml(): string {
  return [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1" />',
    '<meta name="robots" content="noindex,nofollow" />',
    "<title>Dashboard unavailable | AOHYS</title>",
    "</head>",
    '<body data-dashboard-shell="unavailable">',
    "<main>",
    "<h1>Dashboard is temporarily unavailable</h1>",
    "<p>The private dashboard could not be loaded. Public pages and lead intake remain separate.</p>",
    "</main>",
    "</body>",
    "</html>",
  ].join("");
}

async function reportDashboardWorkerFailure(
  url: URL,
  env: WorkerEnv,
  error: unknown,
): Promise<void> {
  if (env.AOHYS_ENV !== "production" || url.hostname !== "aohys.com") {
    return;
  }

  try {
    await capturePostHogServerEvent(toPostHogServerEnv(env), {
      event: "dashboard_runtime_exception",
      distinctId: `dashboard:${env.AOHYS_ENV}`,
      properties: {
        environment: env.AOHYS_ENV,
        source: "cloudflare_pages_dashboard",
        path: normalizeDashboardPath(url.pathname),
        errorType: error instanceof Error ? error.name : "UnknownError",
      },
    });
  } catch {
    // Fallback reporting is best-effort; the Worker must still avoid a raw 1101.
  }
}

function withHeaders(
  response: Response,
  extraHeaders: Readonly<Record<string, string>>,
): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(extraHeaders)) {
    headers.set(name, value);
  }

  return new Response(
    NULL_BODY_STATUSES.has(response.status) ? null : response.body,
    {
      status: response.status,
      statusText: response.statusText,
      headers,
    },
  );
}

async function handleDashboardRoute(
  request: Request,
  url: URL,
  env: WorkerEnv,
): Promise<Response> {
  const normalizedPath = normalizeDashboardPath(url.pathname);
  const dashboardEnv = toDashboardEnv(env);

  try {
    if (
      isLocalDevAuthEnabled(url, env) &&
      normalizedPath !== "/dashboard/sign-out" &&
      normalizedPath !== "/dashboard/sign-in" &&
      normalizedPath !== "/dashboard/sign-in/google"
    ) {
      const configuredAdmins = parseAdminAllowlist(env.ADMIN_EMAIL);
      const localAdminEmail = configuredAdmins[0] ?? "admin@aohys.local";
      const localAuthOrigin = resolveLocalAuthOrigin(url, env);
      const localEnv: Partial<DashboardAccessEnvironment> &
        Record<string, string | undefined> = {
        ...dashboardEnv,
        AOHYS_ENV: "local",
        PUBLIC_SITE_URL: env.PUBLIC_SITE_URL?.trim() || url.origin,
        BETTER_AUTH_URL: env.BETTER_AUTH_URL?.trim() || url.origin,
        BETTER_AUTH_TRUSTED_ORIGINS:
          env.BETTER_AUTH_TRUSTED_ORIGINS?.trim() || url.origin,
        ADMIN_EMAIL: env.ADMIN_EMAIL?.trim() || localAdminEmail,
        CONVEX_URL: env.CONVEX_URL?.trim() || "http://127.0.0.1:3210",
        CONVEX_SITE_URL: env.CONVEX_SITE_URL?.trim() || "http://127.0.0.1:3211",
      };

      const headers = new Headers(request.headers);
      if (!headers.has("cookie")) {
        headers.set("cookie", "aohys.local_dev_auth=1");
      }
      const localRequest = new Request(request.url, {
        method: request.method,
        headers,
      });

      const localFetchSession: DashboardFetch = async (input, init) => {
        const target =
          typeof input === "string"
            ? input
            : input instanceof URL
              ? input.toString()
              : input.url;
        if (target.endsWith("/api/auth/get-session")) {
          if (localAuthOrigin) {
            return fetch(`${localAuthOrigin}/api/auth/get-session`, {
              method: "GET",
              headers: init?.headers ?? {},
            });
          }
          return new Response(
            JSON.stringify({ user: { email: localAdminEmail } }),
            {
              status: 200,
              headers: { "content-type": "application/json; charset=utf-8" },
            },
          );
        }
        return fetch(input, init);
      };

      return await safeHandleDashboardRequest(
        localRequest,
        localEnv,
        localFetchSession,
      );
    }

    return await safeHandleDashboardRequest(request, dashboardEnv);
  } catch (error) {
    await reportDashboardWorkerFailure(url, env, error);
    return new Response(unavailableDashboardHtml(), {
      status: 502,
      headers: FALLBACK_PRIVATE_HTML_HEADERS,
    });
  }
}

async function handleAuthRoute(
  request: Request,
  url: URL,
  env: WorkerEnv,
): Promise<Response> {
  const subpath =
    url.pathname === "/api/auth" ? "" : url.pathname.slice("/api/auth/".length);

  try {
    const localAuthOrigin = resolveLocalAuthOrigin(url, env);
    if (localAuthOrigin) {
      return await proxyAuthRequest(
        request,
        { CONVEX_SITE_URL: localAuthOrigin },
        subpath,
      );
    }
    return await proxyAuthRequest(request, toAuthProxyEnv(env), subpath);
  } catch {
    return new Response(
      JSON.stringify({ error: "Auth proxy is temporarily unavailable." }),
      {
        status: 503,
        headers: AUTH_PROXY_FALLBACK_HEADERS,
      },
    );
  }
}

async function handleCspRoute(
  request: Request,
  env: WorkerEnv,
): Promise<Response> {
  try {
    return await handleCspReportRequest(request, toCspReportEnv(env));
  } catch {
    return new Response(null, {
      status: 204,
      headers: FALLBACK_PRIVATE_NO_STORE_HEADERS,
    });
  }
}

async function handleDashboardAppAssetRoute(
  request: Request,
  url: URL,
  env: WorkerEnv,
): Promise<Response> {
  let response: Response;

  if (env.DASHBOARD) {
    const rewrittenUrl = new URL(url.toString());
    const stripped =
      rewrittenUrl.pathname.slice("/dashboard-app".length) || "/";
    rewrittenUrl.pathname = stripped.startsWith("/")
      ? stripped
      : `/${stripped}`;
    const rewrittenRequest = new Request(rewrittenUrl.toString(), request);
    response = await env.DASHBOARD.fetch(rewrittenRequest);

    if (response.status === 404) {
      response = await env.ASSETS.fetch(request);
    }
  } else {
    response = await env.ASSETS.fetch(request);
  }

  return withHeaders(response, PRIVATE_NO_STORE_HEADERS);
}

function withLocalLoopbackCsp(
  response: Response,
  url: URL,
  env: WorkerEnv,
): Response {
  if (!isLocalDevAuthEnabled(url, env)) return response;
  const csp = response.headers.get("content-security-policy");
  if (!csp) return response;
  const relaxed = csp
    .replace(
      "connect-src 'self'",
      "connect-src 'self' http://127.0.0.1:* ws://127.0.0.1:* http://localhost:* ws://localhost:*",
    )
    .replace(
      "form-action 'self'",
      "form-action 'self' http://127.0.0.1:* http://localhost:*",
    );
  return withHeaders(response, { "content-security-policy": relaxed });
}

const worker = {
  async fetch(
    request: Request,
    env: WorkerEnv,
    _ctx?: WorkerExecutionContext,
  ): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;

    if (pathname === "/dashboard" || pathname.startsWith("/dashboard/")) {
      return withLocalLoopbackCsp(
        await handleDashboardRoute(request, url, env),
        url,
        env,
      );
    }

    if (
      pathname === "/dashboard-app" ||
      pathname.startsWith("/dashboard-app/")
    ) {
      return handleDashboardAppAssetRoute(request, url, env);
    }

    if (pathname === "/api/auth" || pathname.startsWith("/api/auth/")) {
      return handleAuthRoute(request, url, env);
    }

    if (pathname === "/ingest" || pathname.startsWith("/ingest/")) {
      return handlePostHogProxyRequest(request, toPostHogProxyEnv(env));
    }

    if (
      pathname === "/observability/csp" ||
      pathname === "/observability/csp/"
    ) {
      return handleCspRoute(request, env);
    }

    const assetResponse = await env.ASSETS.fetch(request);
    return withLocalLoopbackCsp(
      withHeaders(assetResponse, BASE_SECURITY_HEADERS),
      url,
      env,
    );
  },
};

export default worker;
