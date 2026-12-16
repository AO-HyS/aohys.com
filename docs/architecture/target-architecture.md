# AOHYS — Target Architecture (AO Stack)

- **Status:** Approved (progressive migration on `develop`; zero impact to production without explicit promotion to `main`)
- **Production Convex deployment preserved:** Strictly additive schema; active tables (`leads`, `mediaMetadata`, `siteSettings`, `caseStudyMetadata`, `projectDrafts`, `resumeDrafts`, `resumeVersions`, `publicationRequests`, `publicationAttempts`, `publicationReceipts`, `auditEvents`) remain backwards-compatible.
- **Identity & access:** Better Auth + Google OAuth + fail-closed `ADMIN_EMAIL` allowlist retained.
- **Media delivery:** Cloudflare Images retained (`cloudflare-r2` remains non-writable for direct uploads).
- **Public site standard:** The 10/10 **Horizonte + Ma** Astro public site (`aohys.com`) is preserved while moving edge hosting to Cloudflare Workers managed by Alchemy v2, serving `/dashboard` on the same origin.

## 1. Design Principles

1. **Single pure domain source of truth (`@aohys/domain`):** Domain vocabularies, error taxonomy, fail-closed admin allowlist policy, and state machines live in `packages/domain` on **Effect v4 (`effect@4.1.7`)** with **zero imports from `@aohys/*` or `convex`**.
2. **Additive production schema:** No destructive migrations touch live Convex tables. New columns or tables are strictly additive and optional so in-flight Release Train callbacks and deployed clients never break.
3. **Explicit environment contract & zero committed secrets:** Every runtime variable is declared in `@aohys/config/env` (`packages/config/env/contract.mjs`, checked by `packages/config/env/check-env.mjs`) aligned with `@aohys/environment`. Zero secret `.env` files are committed to git; only the sanitized `.env.example` template required by `verify:foundation` exists in the repository. Real values live in Convex Environment Variables, Cloudflare Workers vars/secrets, GitHub Environments, or Alchemy v2 stage bindings.
4. **Zero automated tests:** Quality rests on four defenses—Oxlint + strict TypeScript, independent P0/P1 code review, architectural fitness checks, and real-product verification (`verify-aohys` and browser observation).

## 2. Target Topology

```mermaid
flowchart LR
  Visitor["Public Visitor"] --> Worker["apps/site (Astro on Cloudflare Workers)"]
  Admin["Allowed Admin"] --> Worker
  Worker -->|"/dashboard/* same-origin SPA"| Dashboard["apps/dashboard (Vite + React 19)"]
  Worker -->|"/api/auth/* proxy + /ingest proxy"| Convex["Convex Backend + Effect v4"]
  Dashboard -->|"WebSocket RPC + Better Auth session"| Convex
  Convex -->|"OAuth verify"| Google["Google OAuth (Better Auth)"]
  Dashboard -->|"Direct upload URL"| CFImages["Cloudflare Images"]
  Worker -->|"Image delivery"| CFImages
  Convex -->|"Lead emails"| Resend["Resend"]
  Convex -->|"Durable dispatch"| GH["GitHub Release Train"]
  Worker -->|"Production-only /ingest"| PostHog["PostHog (production)"]
  Infra["infra/ (Alchemy v2)"] -.->|"Manages dev / preview / prod"| Worker
```

### Runtime Surfaces (`apps/*`)

- **Public site & edge router (`apps/site`):** Preserves the 10/10 **Horizonte + Ma** Astro public site on **Cloudflare Workers** (`apps/site/src/worker.ts`). Serves the public bilingual site (`en` / `es`), proxies Better Auth (`/api/auth/*` via `apps/site/src/auth-proxy.ts`), enforces dashboard access gates (`apps/site/src/dashboard-access.ts`), proxies production-only PostHog `/ingest`, and serves the private dashboard bundle under same-origin `/dashboard`.
- **Private dashboard (`apps/dashboard`):** Vite + React 19 operational workspace mounted on same-origin `/dashboard` for leads, projects/case studies, resume drafts & versions, media curation, site settings, and durable publication dispatch.
- **Backend (`apps/backend` -> target `packages/backend`):** Convex schema, `adminQuery` / `adminMutation` wrappers, Better Auth component, HTTP actions, durable publication workflow, and append-only `auditEvents`.

### Shared Packages (`packages/*`)

- **`@aohys/domain` (`packages/domain`):** Pure **Effect v4 (`effect@4.1.7`)** domain layer. Owns `DomainError` + HTTP status mapping (`errors.ts`), all 27 canonical vocabularies via `Schema.Literals` (`enums.ts`), fail-closed admin session policy (`auth.ts`), and pure state machines (`state-machines.ts`). **Zero `@aohys/*` or `convex` dependencies.**
- **`@aohys/effect-convex` (`packages/effect-convex`):** Effect v4 boundary adapter for Convex. Runs programs in `transaction` mode (`MixedScheduler('sync')` + `PreventSchedulerYield`) or `action` mode, strictly decodes/encodes Effect Schemas (`decodeStrict`, `encodeStrict`, `decodeJsonBody`), projects schemas to `convex/values` validators (`convexValidator`, `convexFields`, `ConvexId`, `ConvexBytes`, `ConvexInt64`), and translates failures to public-safe `ConvexError({ code, message })` or JSON HTTP `Response` objects without leaking stack traces.
- **`@aohys/config` (`packages/config`):** Canonical environment contract (`env/contract.mjs`) and guard script (`env/check-env.mjs`), shared strict TypeScript config (`tsconfig.base.json`), Oxlint architecture rules (`oxlint.architecture.json`), and canonical brand origins (`src/brand.config.ts`).
- **Existing packages preserved during migration:** `@aohys/core` (re-exporting vocabularies from `@aohys/domain` once wired), `@aohys/environment`, `@aohys/content-graph`, `@aohys/release-train`, plus upcoming `@aohys/design-tokens` and `@aohys/ui`.

## 3. Dependency Direction & Boundaries

- `apps/*` -> `@aohys/domain`, `@aohys/config`, `@aohys/core`, `@aohys/content-graph`, `@aohys/environment`, `@aohys/ui`, `@aohys/design-tokens`.
- Backend (`apps/backend` / `packages/backend`) -> `@aohys/effect-convex`, `@aohys/domain`, `@aohys/core`, `@aohys/environment`, `@aohys/content-graph`.
- `@aohys/effect-convex` -> `@aohys/domain`, `convex`, `effect@4.1.7`.
- `@aohys/domain` -> `effect@4.1.7` **only**. Never imports `@aohys/*`, `convex`, React, Astro, or Node APIs.
- Cross-imports between `apps/*` are forbidden.

## 4. Authentication & Authorization

- Better Auth runs inside Convex with Google OAuth (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `BETTER_AUTH_TRUSTED_ORIGINS`).
- `assertAdminSession` and `isAllowedAdminEmail` in `@aohys/domain/auth` enforce a **fail-closed** allowlist from `ADMIN_EMAIL`: an empty allowlist, missing session, invalid email, or non-matching address always fails (`UNAUTHORIZED` or `FORBIDDEN`).
- Local hermetic development supports `AOHYS_LOCAL_DEV_AUTH` without cloud OAuth secrets and is strictly disallowed in `preview` and `production`.

## 5. Infrastructure, Risk Classification & Release Governance

- **Infrastructure (`infra/`):** **Alchemy v2** provisions Cloudflare Workers routes, static assets, environment variables, and bindings per stage (`dev`, `preview`, `prod`) using `ALCHEMY_STATE_DIR`.
- **Risk classification (`config/niveles.json`):** Changes under `packages/domain/**`, `packages/effect-convex/**`, `packages/backend/convex/**`, `apps/backend/convex/**`, `packages/config/env/**`, `infra/**`, `apps/site/src/worker.ts`, `apps/site/src/dashboard-access.ts`, `apps/site/src/auth-proxy.ts`, `config/niveles.json`, workflows, hooks, or root workspace config are classified `critico` and require an independent P0/P1 read and recorded verification before merging to `develop`.
- **Production promotion:** Exclusively via reviewed PR `develop` -> `main`, Release Train smoke checks, and explicit owner authorization.
