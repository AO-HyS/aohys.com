// AOHYS Cloudflare infrastructure stack (Alchemy v2 + Effect v4).
//
// Provisions per accepted stage (`dev`, `preview`, `prod`):
//   1. Dashboard SPA Worker (`aohys-dashboard-<stage>`) serving `apps/dashboard/dist`
//      as a single-page application (consumed via service binding from the Site Worker
//      so `/dashboard` and `/dashboard-app/*` stay on the same domain for Better Auth
//      same-domain cookies and `noindex` / `no-store` headers).
//   2. Site Worker (`aohys-site-<stage>`) wired to `apps/site/src/worker.ts` with
//      prebuilt static Astro assets (`apps/site/dist`), `DASHBOARD` service binding,
//      and `runWorkerFirst` routing for `/dashboard`, `/dashboard/*`, `/dashboard-app`,
//      `/dashboard-app/*`, `/api/auth/*`, `/ingest/*`, and `/observability/csp`.
//
// Media remains on Cloudflare Images (`CLOUDFLARE_IMAGES_ACCOUNT_HASH`); no R2 bucket
// or media proxy worker is provisioned. Canonical production host redirects live in
// `cloudflare/redirect-rules.json`.
//
// Environment inputs (no `.env` files):
//   ALCHEMY_STATE_DIR               Absolute state directory outside the repo
//   AOHYS_SITE_ASSETS_DIR           Built static Astro output (default: apps/site/dist)
//   AOHYS_DASHBOARD_ASSETS_DIR      Built dashboard SPA assets (default: apps/dashboard/dist)
//   PUBLIC_SITE_URL                 Canonical site URL (defaults to https://aohys.com on prod)
//   CONVEX_URL                      Convex deployment URL
//   CONVEX_SITE_URL                 Convex HTTP actions URL
//   BETTER_AUTH_URL                 Trusted Better Auth base URL (defaults to https://aohys.com on prod)
//   BETTER_AUTH_TRUSTED_ORIGINS     Comma-separated Better Auth trusted origins
//   ADMIN_EMAIL                     Comma-separated admin allowlist (bound as secret_text)
//   PUBLIC_POSTHOG_KEY              Production-only PostHog key (refused on dev/preview; secret_text on prod)
//   PUBLIC_RELEASE_SHA              Full 40-character git release SHA
//   CLOUDFLARE_IMAGES_ACCOUNT_HASH  Cloudflare Images delivery account hash

import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import {
  makeLocalState,
  type PersistedState,
  State,
  type StateService,
  StateStoreError,
} from "alchemy/State";
import * as Effect from "effect/Effect";
import type * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import type * as Path from "effect/Path";
import * as Redacted from "effect/Redacted";

import { StageRefusedError, stageTemplate } from "./stage.ts";
import { resolveStateRoot } from "./state-root.ts";

export const STACK_NAME = "aohys";
const COMPATIBILITY_DATE = "2026-06-29";
const SITE_WORKER_FIRST_PATHS = [
  "/dashboard",
  "/dashboard/*",
  "/dashboard-app",
  "/dashboard-app/*",
  "/api/auth/*",
  "/ingest/*",
  "/observability/csp",
];

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const fromRepo = (value: string | undefined, fallback: string): string =>
  path.resolve(
    repoRoot,
    value === undefined || value === "" ? fallback : value,
  );

function stateRoot(): string {
  const resolved = resolveStateRoot(process.env.ALCHEMY_STATE_DIR, repoRoot);
  if ("problem" in resolved) throw new Error(resolved.problem);
  return resolved.root;
}

const siteWorkerMain = path.join(repoRoot, "apps/site/src/worker.ts");
const siteAssetsDir = fromRepo(
  process.env.AOHYS_SITE_ASSETS_DIR,
  "apps/site/dist",
);
const dashboardAssetsDir = fromRepo(
  process.env.AOHYS_DASHBOARD_ASSETS_DIR,
  "apps/dashboard/dist",
);

const optionalEnv = (key: string): string | undefined => {
  const value = process.env[key]?.trim();
  return value && value.length > 0 ? value : undefined;
};

function stateScopeProblem(
  stack: string,
  stage: string | undefined,
): string | null {
  if (stack !== STACK_NAME) return `stack "${stack}" is not ${STACK_NAME}`;
  if (stage === undefined) {
    return "an operation over every stage of the stack is refused";
  }
  try {
    stageTemplate(stage);
    return null;
  } catch (error) {
    if (error instanceof StageRefusedError) return error.message;
    throw error;
  }
}

const scoped = <A>(
  operation: string,
  request: { readonly stack: string; readonly stage?: string },
  run: () => Effect.Effect<A, StateStoreError>,
): Effect.Effect<A, StateStoreError> => {
  const problem = stateScopeProblem(request.stack, request.stage);
  if (problem === null) return run();
  return Effect.fail(
    new StateStoreError({
      message: `state ${operation} refused for ${request.stack}/${request.stage ?? "*"}: ${problem}`,
    }),
  );
};

export function guardStateService(inner: StateService): StateService {
  return {
    id: inner.id,
    getVersion: () => inner.getVersion(),
    listStacks: () =>
      Effect.map(inner.listStacks(), (stacks) =>
        stacks.filter((stack) => stack === STACK_NAME),
      ),
    listStages: (stack) =>
      stack === STACK_NAME
        ? Effect.map(inner.listStages(stack), (stages) =>
            stages.filter((stage) => stateScopeProblem(stack, stage) === null),
          )
        : Effect.succeed([]),
    get: (request) => scoped("get", request, () => inner.get(request)),
    getReplacedResources: (request) =>
      scoped("getReplacedResources", request, () =>
        inner.getReplacedResources(request),
      ),
    set: <V extends PersistedState>(request: {
      stack: string;
      stage: string;
      fqn: string;
      value: V;
    }) => scoped("set", request, () => inner.set(request)),
    delete: (request) => scoped("delete", request, () => inner.delete(request)),
    deleteStack: (request) =>
      scoped("deleteStack", request, () => inner.deleteStack(request)),
    list: (request) => scoped("list", request, () => inner.list(request)),
    getOutput: (request) =>
      scoped("getOutput", request, () => inner.getOutput(request)),
    setOutput: (request) =>
      scoped("setOutput", request, () => inner.setOutput(request)),
  };
}

const stageState = () =>
  Layer.effect(
    State,
    Effect.gen(function* () {
      const platform = yield* Effect.context<
        FileSystem.FileSystem | Path.Path
      >();
      const context = yield* Alchemy.AlchemyContext;
      return yield* Effect.cached(
        makeLocalState().pipe(
          Effect.provideService(Alchemy.AlchemyContext, {
            ...context,
            dotAlchemy: stateRoot(),
          }),
          Effect.provideContext(platform),
          Effect.map(guardStateService),
        ),
      );
    }),
  );

function requireBuiltAssets(
  label: string,
  directory: string,
  entry: string,
): void {
  const target = path.join(directory, entry);
  if (!existsSync(target)) {
    throw new Error(
      `${label} assets not found at ${target}; run pnpm build first`,
    );
  }
}

const stageProviders = () =>
  Layer.unwrap(
    Effect.gen(function* () {
      stageTemplate(yield* Alchemy.Stage);
      return Cloudflare.providers();
    }),
  );

export default Alchemy.Stack(
  STACK_NAME,
  { providers: stageProviders(), state: stageState() },
  Effect.gen(function* () {
    const template = stageTemplate(yield* Alchemy.Stage);

    requireBuiltAssets("site", siteAssetsDir, "index.html");
    requireBuiltAssets("dashboard", dashboardAssetsDir, "index.html");

    const publicPosthogKey = optionalEnv("PUBLIC_POSTHOG_KEY");
    if (template.stage !== "prod" && publicPosthogKey !== undefined) {
      throw new Error(
        `PUBLIC_POSTHOG_KEY is forbidden on stage "${template.stage}" (${template.environment}); PostHog telemetry is production-only.`,
      );
    }

    const localDevAuth = optionalEnv("AOHYS_LOCAL_DEV_AUTH");
    if (
      template.stage !== "dev" &&
      localDevAuth !== undefined &&
      localDevAuth.toLowerCase() !== "false" &&
      localDevAuth !== "0"
    ) {
      throw new Error(
        `AOHYS_LOCAL_DEV_AUTH is forbidden on stage "${template.stage}" (${template.environment}).`,
      );
    }

    const publicSiteUrl =
      optionalEnv("PUBLIC_SITE_URL") ??
      (template.stage === "prod" ? "https://aohys.com" : undefined);
    const convexUrl = optionalEnv("CONVEX_URL");
    const convexSiteUrl = optionalEnv("CONVEX_SITE_URL");
    const betterAuthUrl =
      optionalEnv("BETTER_AUTH_URL") ??
      (template.stage === "prod" ? "https://aohys.com" : undefined);
    const betterAuthTrustedOrigins = optionalEnv("BETTER_AUTH_TRUSTED_ORIGINS");
    const adminEmail = optionalEnv("ADMIN_EMAIL");
    const publicReleaseSha = optionalEnv("PUBLIC_RELEASE_SHA");
    const cloudflareImagesAccountHash = optionalEnv(
      "CLOUDFLARE_IMAGES_ACCOUNT_HASH",
    );

    const dashboard = yield* Cloudflare.Worker("Dashboard", {
      name: template.dashboard.workerName,
      workersDev: true,
      compatibility: { date: COMPATIBILITY_DATE },
      observability: { enabled: false },
      assets: {
        directory: dashboardAssetsDir,
        notFoundHandling: "single-page-application",
      },
    });

    const previewRoutesEnabled =
      template.stage === "preview" &&
      optionalEnv("AOHYS_PREVIEW_ROUTES_ENABLED") !== "false";
    const productionRoutesEnabled =
      template.stage === "prod" &&
      optionalEnv("AOHYS_PRODUCTION_ROUTES_ENABLED") !== "false";

    const siteRoutes = productionRoutesEnabled
      ? [
          { pattern: "aohys.com/*", zoneName: "aohys.com" },
          { pattern: "www.aohys.com/*", zoneName: "aohys.com" },
        ]
      : previewRoutesEnabled
        ? [{ pattern: "preview.aohys.com/*", zoneName: "aohys.com" }]
        : undefined;

    const site = yield* Cloudflare.Worker("Site", {
      name: template.site.workerName,
      main: siteWorkerMain,
      workersDev: true,
      ...(siteRoutes ? { routes: siteRoutes } : {}),
      compatibility: {
        date: COMPATIBILITY_DATE,
        flags: ["nodejs_compat"],
      },
      observability: { enabled: true },
      assets: {
        directory: siteAssetsDir,
        notFoundHandling: "404-page",
        runWorkerFirst: SITE_WORKER_FIRST_PATHS,
      },
      env: {
        DASHBOARD: dashboard,
        AOHYS_ENV: template.environment,
        ...(publicSiteUrl ? { PUBLIC_SITE_URL: publicSiteUrl } : {}),
        ...(convexUrl ? { CONVEX_URL: convexUrl } : {}),
        ...(convexSiteUrl ? { CONVEX_SITE_URL: convexSiteUrl } : {}),
        ...(betterAuthUrl ? { BETTER_AUTH_URL: betterAuthUrl } : {}),
        ...(betterAuthTrustedOrigins
          ? { BETTER_AUTH_TRUSTED_ORIGINS: betterAuthTrustedOrigins }
          : {}),
        ...(adminEmail ? { ADMIN_EMAIL: Redacted.make(adminEmail) } : {}),
        ...(publicReleaseSha ? { PUBLIC_RELEASE_SHA: publicReleaseSha } : {}),
        ...(cloudflareImagesAccountHash
          ? { CLOUDFLARE_IMAGES_ACCOUNT_HASH: cloudflareImagesAccountHash }
          : {}),
        ...(template.stage === "prod" && publicPosthogKey
          ? { PUBLIC_POSTHOG_KEY: Redacted.make(publicPosthogKey) }
          : {}),
      },
    });

    return {
      stage: template.stage,
      environment: template.environment,
      siteWorker: template.site.workerName,
      dashboardWorker: template.dashboard.workerName,
      siteUrl: site.url,
      dashboardUrl: dashboard.url,
    };
  }),
);
