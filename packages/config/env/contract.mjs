/**
 * Canonical AOHYS environment contract aligned with packages/environment/src/index.ts
 * and the AO-Stack Workers / Alchemy v2 target topology.
 *
 * RULE:
 * Zero committed secret `.env` files (.env, .env.local, .env.production, etc.).
 * Only the sanitized public `.env.example` template required by `verify:foundation`
 * may exist in git; real runtime values live in Convex Environment Variables,
 * Cloudflare Workers vars/secrets, GitHub Environments, or Alchemy v2 stage bindings.
 */

export const ENV_POLICY = Object.freeze({
  allowCommittedSecretEnvFiles: false,
  allowedPublicExampleFiles: Object.freeze(['.env.example']),
  note: 'Zero committed .env secret files permitted. Only the sanitized .env.example template may exist in git; real values live exclusively in Convex env vars, Cloudflare Workers vars/secrets, GitHub Environments, or Alchemy v2 stage bindings.',
})

export const VALID_RUNTIMES = Object.freeze([
  'convex',
  'site',
  'dashboard',
  'infra',
  'release-job',
])

export const ENV_CONTRACT = Object.freeze([
  // -------------------------------------------------------------------------
  // Core site & local hermetic dev
  // -------------------------------------------------------------------------
  {
    name: 'AOHYS_ENV',
    provider: 'core',
    runtimes: ['convex', 'site', 'dashboard', 'infra', 'release-job'],
    visibility: 'public',
    required: true,
    allowedValues: ['local', 'preview', 'production'], // domain-vocabulary-ok
    storage: 'Convex env vars, Cloudflare Workers vars, GitHub Environments & Alchemy v2',
    description: 'Environment Contract name for the current runtime.',
  },
  {
    name: 'AOHYS_LOCAL_DEV_AUTH',
    provider: 'core',
    runtimes: ['convex', 'site', 'dashboard', 'infra'],
    visibility: 'public',
    required: false,
    allowedValues: ['0', '1', 'true', 'false'],
    storage: 'Hermetic local dev runtime only (never enabled in preview/production)',
    description:
      'Enables hermetic local development admin auth without cloud Google OAuth credentials.',
  },
  {
    name: 'PUBLIC_SITE_URL',
    provider: 'core',
    runtimes: ['convex', 'site', 'dashboard', 'infra', 'release-job'],
    visibility: 'public',
    required: true,
    storage: 'Convex env vars, Cloudflare Workers vars, GitHub Environments & Alchemy v2',
    description: 'Canonical URL for the current public site environment.',
  },
  {
    name: 'PUBLIC_CONTACT_ENDPOINT',
    provider: 'core',
    runtimes: ['convex', 'site', 'infra', 'release-job'],
    visibility: 'public',
    required: true,
    storage: 'Convex env vars, Cloudflare Workers vars & GitHub Environments',
    description: 'Public contact submission endpoint, backed by the Convex HTTP action.',
  },
  {
    name: 'PUBLIC_CONTACT_EMAIL',
    provider: 'core',
    runtimes: ['convex', 'site', 'release-job'],
    visibility: 'public',
    required: true,
    storage: 'Convex env vars, Cloudflare Workers vars & GitHub Environments',
    description: 'Public contact email displayed in the site.',
  },
  {
    name: 'PUBLIC_WHATSAPP_URL',
    provider: 'core',
    runtimes: ['convex', 'site', 'release-job'],
    visibility: 'public',
    required: true,
    storage: 'Convex env vars, Cloudflare Workers vars & GitHub Environments',
    description: 'Public WhatsApp contact URL.',
  },
  {
    name: 'SMOKE_CONTACT_SUBMIT',
    provider: 'core',
    runtimes: ['release-job'],
    visibility: 'public',
    required: false,
    allowedValues: ['0', '1', 'true', 'false'],
    storage: 'GitHub Environments (preview)',
    description:
      'Opt-in flag for the preview release smoke to submit a real contact lead.',
  },

  // -------------------------------------------------------------------------
  // Convex
  // -------------------------------------------------------------------------
  {
    name: 'CONVEX_URL',
    provider: 'convex',
    runtimes: ['convex', 'site', 'dashboard', 'infra', 'release-job'],
    visibility: 'public',
    required: true,
    storage: 'Convex env vars, Cloudflare Workers vars, GitHub Environments & Alchemy v2',
    description:
      'Convex deployment URL consumed by server code and the dashboard SPA runtime.',
  },
  {
    name: 'CONVEX_DEPLOYMENT',
    provider: 'convex',
    runtimes: ['convex', 'infra', 'release-job'],
    visibility: 'public',
    required: true,
    storage: 'Convex env vars, GitHub Environments & Alchemy v2',
    description: 'Convex deployment selector for the target environment.',
  },
  {
    name: 'CONVEX_SITE_URL',
    provider: 'convex',
    runtimes: ['convex', 'site', 'dashboard', 'infra', 'release-job'],
    visibility: 'public',
    required: true,
    storage: 'Convex env vars, Cloudflare Workers vars, GitHub Environments & Alchemy v2',
    description: 'Convex HTTP actions URL generated for the target deployment.',
  },
  {
    name: 'CONVEX_DEPLOY_KEY',
    provider: 'convex',
    runtimes: ['infra', 'release-job'],
    visibility: 'secret',
    required: true,
    storage: 'GitHub Environment secret & operator shell',
    description:
      'GitHub Environment secret used by CI/release flows to deploy Convex and record operator receipts.',
  },

  // -------------------------------------------------------------------------
  // Better Auth & Google OAuth
  // -------------------------------------------------------------------------
  {
    name: 'BETTER_AUTH_SECRET',
    provider: 'better-auth',
    runtimes: ['convex', 'infra', 'release-job'],
    visibility: 'secret',
    required: true,
    storage: 'Convex secret env var & GitHub Environment secret',
    description:
      'Better Auth secret for signed auth state, owned by the Convex auth runtime.',
  },
  {
    name: 'BETTER_AUTH_URL',
    provider: 'better-auth',
    runtimes: ['convex', 'site', 'dashboard', 'infra', 'release-job'],
    visibility: 'public',
    required: true,
    storage: 'Convex env vars, Cloudflare Workers vars, GitHub Environments & Alchemy v2',
    description: 'Trusted Better Auth base URL for the current environment.',
  },
  {
    name: 'BETTER_AUTH_TRUSTED_ORIGINS',
    provider: 'better-auth',
    runtimes: ['convex', 'site', 'infra', 'release-job'],
    visibility: 'public',
    required: true,
    storage: 'Convex env vars, Cloudflare Workers vars & GitHub Environments',
    description:
      'Comma-separated origins accepted by Better Auth for the current environment.',
  },
  {
    name: 'ADMIN_EMAIL',
    provider: 'better-auth',
    runtimes: ['convex', 'site', 'infra', 'release-job'],
    visibility: 'public',
    required: true,
    storage: 'Convex env vars, Cloudflare Workers vars & GitHub Environments',
    description: 'Comma-separated admin allowlist email addresses (fail-closed).',
  },
  {
    name: 'GOOGLE_CLIENT_ID',
    provider: 'better-auth',
    runtimes: ['convex', 'infra', 'release-job'],
    visibility: 'public',
    required: true,
    storage: 'Convex env vars & GitHub Environments',
    description:
      'Google OAuth client identifier used by Better Auth social sign-in.',
  },
  {
    name: 'GOOGLE_CLIENT_SECRET',
    provider: 'better-auth',
    runtimes: ['convex', 'infra', 'release-job'],
    visibility: 'secret',
    required: true,
    storage: 'Convex secret env var & GitHub Environment secret',
    description:
      'Google OAuth client secret used only by Better Auth server routes.',
  },

  // -------------------------------------------------------------------------
  // Cloudflare Workers, Cloudflare Images & Alchemy v2
  // -------------------------------------------------------------------------
  {
    name: 'CLOUDFLARE_ACCOUNT_ID',
    provider: 'cloudflare',
    runtimes: ['convex', 'infra', 'release-job'],
    visibility: 'public',
    required: true,
    storage: 'Convex env vars, GitHub Environments & Alchemy v2',
    description:
      'Cloudflare account identifier for Workers/Alchemy deployments and Images direct-upload URLs.',
  },
  {
    name: 'CLOUDFLARE_API_TOKEN',
    provider: 'cloudflare',
    runtimes: ['infra', 'release-job'],
    visibility: 'secret',
    required: true,
    storage: 'GitHub Environment secret & operator shell for Alchemy v2 / Wrangler',
    description:
      'Cloudflare API token used by Alchemy v2 and Wrangler to deploy Workers.',
  },
  {
    name: 'CLOUDFLARE_PROJECT_NAME',
    provider: 'cloudflare',
    runtimes: ['infra', 'release-job'],
    visibility: 'public',
    required: true,
    storage: 'GitHub Environments & Alchemy v2 stage config',
    description: 'Cloudflare Workers/Pages project name (aohys-com).',
  },
  {
    name: 'CLOUDFLARE_IMAGES_ACCOUNT_HASH',
    provider: 'cloudflare',
    runtimes: ['convex', 'site', 'dashboard', 'infra', 'release-job'],
    visibility: 'public',
    required: true,
    storage: 'Convex env vars, Cloudflare Workers vars, GitHub Environments & Alchemy v2',
    description:
      'Cloudflare Images delivery account hash for public and dashboard media URLs.',
  },
  {
    name: 'CLOUDFLARE_IMAGES_API_TOKEN',
    provider: 'cloudflare',
    runtimes: ['convex', 'infra', 'release-job'],
    visibility: 'secret',
    required: true,
    storage: 'Convex secret env var & GitHub Environment secret',
    description:
      'Narrow Cloudflare Images token used by Convex to create direct upload URLs.',
  },
  {
    name: 'ALCHEMY_STATE_DIR',
    provider: 'cloudflare',
    runtimes: ['infra'],
    visibility: 'public',
    required: false,
    storage: 'Local shell / CI runner env for Alchemy v2 state store',
    description:
      'Local or CI state directory for Alchemy v2 stage deployments (dev, preview, prod).',
  },

  // -------------------------------------------------------------------------
  // PostHog (production-only)
  // -------------------------------------------------------------------------
  {
    name: 'PUBLIC_POSTHOG_KEY',
    provider: 'posthog',
    runtimes: ['convex', 'site', 'infra', 'release-job'],
    visibility: 'public',
    required: false,
    productionOnly: true,
    storage: 'Cloudflare Workers vars (production) & GitHub Environment (production)',
    description:
      'Production-only PostHog public key; browser traffic uses the first-party /ingest proxy.',
  },

  // -------------------------------------------------------------------------
  // Resend
  // -------------------------------------------------------------------------
  {
    name: 'RESEND_API_KEY',
    provider: 'resend',
    runtimes: ['convex', 'release-job'],
    visibility: 'secret',
    required: true,
    storage: 'Convex secret env var & GitHub Environment secret',
    description: 'Server-only Resend API key for lead notifications.',
  },
  {
    name: 'RESEND_FROM',
    provider: 'resend',
    runtimes: ['convex', 'release-job'],
    visibility: 'public',
    required: true,
    storage: 'Convex env vars & GitHub Environments',
    description: 'Verified sender identity for lead notifications.',
  },
  {
    name: 'LEAD_NOTIFICATION_EMAIL',
    provider: 'resend',
    runtimes: ['convex', 'release-job'],
    visibility: 'public',
    required: true,
    storage: 'Convex env vars & GitHub Environments',
    description: 'Admin inbox for lead notification delivery.',
  },

  // -------------------------------------------------------------------------
  // GitHub Publish & Release Train
  // -------------------------------------------------------------------------
  {
    name: 'PUBLIC_RELEASE_SHA',
    provider: 'github',
    runtimes: ['convex', 'site', 'dashboard', 'infra', 'release-job'],
    visibility: 'public',
    required: true,
    storage: 'Convex env vars, Cloudflare Workers vars & GitHub Release Train',
    description:
      'Full github.sha shared by public browser, Workers edge, and Convex telemetry.',
  },
  {
    name: 'VITE_RELEASE_SHA',
    provider: 'github',
    runtimes: ['dashboard', 'release-job'],
    visibility: 'public',
    required: true,
    storage: 'Dashboard SPA build env & GitHub Release Train',
    description:
      'Full github.sha embedded in the private dashboard browser bundle.',
  },
  {
    name: 'PUBLISH_GITHUB_TOKEN',
    provider: 'github',
    runtimes: ['convex', 'release-job'],
    visibility: 'secret',
    required: true,
    storage: 'Convex secret env var & GitHub Environment secret',
    description:
      'Token used by Convex to queue the Release Train workflow after dashboard publish.',
  },
  {
    name: 'PUBLISH_GITHUB_REPOSITORY',
    provider: 'github',
    runtimes: ['convex', 'release-job'],
    visibility: 'public',
    required: false,
    storage: 'Convex env vars & GitHub Environments',
    description:
      'Optional owner/repo override for dashboard-triggered publish workflow dispatch.',
  },
  {
    name: 'PUBLISH_GITHUB_WORKFLOW_ID',
    provider: 'github',
    runtimes: ['convex', 'release-job'],
    visibility: 'public',
    required: false,
    storage: 'Convex env vars & GitHub Environments',
    description:
      'Optional workflow file override for dashboard-triggered publish workflow dispatch.',
  },
])

export function getEnvForRuntime(runtime) {
  return ENV_CONTRACT.filter((entry) => entry.runtimes.includes(runtime))
}
