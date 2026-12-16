// Hermetic local boundary for AOHYS:
// - Isolated state outside the repository (~/.cache/aohys-local/state/<hash> or $AOHYS_LOCAL_STATE_DIR)
// - Ownership marker (.aohys-local-managed) required before destructive --reset
// - Scrubbed child environments stripping cloud/production secrets
// - Official self-hosted Convex local backend binary cache & admin keygen
// - Optional local app servers: site (Astro :4321) and dashboard (Vite :5173)
//
// ============================================================================
// ENV VAR CONTRACT FOR WAVE 2 (LANE E — `packages/backend` & `apps/site`)
// ============================================================================
// When `node scripts/local/cli.mjs up` runs, it configures the local Convex
// deployment with these exact variables:
//
//   AOHYS_ENV                   = "local"
//   AOHYS_LOCAL_DEV_AUTH        = "true"
//   AOHYS_LOCAL_AUTH_URL        = "http://127.0.0.1:3219"
//   ADMIN_EMAIL                 = "admin@aohys.local"
//   PUBLIC_SITE_URL             = "http://127.0.0.1:4321"
//   BETTER_AUTH_URL             = "http://127.0.0.1:4321/api/auth"
//   BETTER_AUTH_SECRET          = "local-dev-only-secret-not-for-production"
//   BETTER_AUTH_TRUSTED_ORIGINS = "http://127.0.0.1:4321,http://localhost:4321,http://127.0.0.1:5173,http://localhost:5173"
//   GOOGLE_CLIENT_ID            = "local-dev"
//   GOOGLE_CLIENT_SECRET        = "local-dev"
//
// Local auth bridge (`scripts/local/local-auth.mjs` on `AOHYS_LOCAL_AUTH_URL`):
//   1. Better Auth session bridge for `apps/site` dashboard gate:
//      - GET  /get-session (and /api/auth/get-session)
//      - GET  /__local/persona
//      - POST /__local/persona  (body: { persona: "admin"|"unauthorized"|"anonymous" })
//      - GET  /__local/persona/switch?persona=...&redirect=...
//      - Cookie: `aohys_local_persona=admin|unauthorized|anonymous`
//   2. Real RS256 OIDC/JWKS issuer for Convex `auth.config.ts`:
//      - GET /.well-known/openid-configuration
//      - GET /.well-known/jwks.json
//      - GET /token?persona=admin|unauthorized  (and /api/auth/convex/token)
//      Wave 2 Lane E can register `AOHYS_LOCAL_AUTH_URL` (applicationID: "convex")
//      strictly when `process.env.AOHYS_ENV === "local"` and
//      `process.env.AOHYS_LOCAL_DEV_AUTH === "true"`.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  chmodSync,
  closeSync,
  copyFileSync,
  existsSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { arch, platform } from "node:os";
import { join, resolve } from "node:path";
import { probeOk, waitForHttp } from "./probes.mjs";
import {
  processAlive,
  readProcessMeta,
  startLoggedProcess,
  stopTrackedProcess,
} from "./processes.mjs";
import {
  BACKEND_VERSION,
  BINARY_CACHE,
  DEFAULT_PORTS,
  INSTANCE_NAME,
  ROOT,
  SIBLING_BINARY_CACHES,
  STATE_DIR_BASE,
  STATE_MARKER_FILE,
  STATE_ROOT,
  canonicalPath,
  log,
  mkdir,
  rootShaOf,
  warn,
  writePrivate,
} from "./util.mjs";

const CLOUD_ENV_PATTERN =
  /^(CONVEX|CLOUDFLARE|CF_|AWS_|RESEND|POSTHOG|SENTRY|UPSTASH|DATABASE_URL|NEON|VERCEL|GOOGLE_CLIENT_|BETTER_AUTH_|GITHUB_TOKEN|ADMIN_EMAIL|AOHYS_ENV)/;

export const LOCAL_ADMIN_EMAIL = "admin@aohys.local";
export const LOCAL_BETTER_AUTH_SECRET =
  "local-dev-only-secret-not-for-production";

export function mainStateDir() {
  const override = process.env.AOHYS_LOCAL_STATE_DIR?.trim();
  return override
    ? canonicalPath(override)
    : join(STATE_DIR_BASE, rootShaOf(ROOT));
}

export function assertStateOutsideRepo(stateDir) {
  const realState = resolve(stateDir);
  const realRoot = realpathSync(ROOT);
  if (realState === realRoot || realState.startsWith(`${realRoot}/`)) {
    throw new Error(
      `local state directory must stay outside the repository: ${stateDir}`,
    );
  }
}

export function markOwnedStateDir(stateDir) {
  assertStateOutsideRepo(stateDir);
  const markerPath = join(stateDir, STATE_MARKER_FILE);
  if (existsSync(stateDir)) {
    if (existsSync(markerPath)) {
      const parsed = JSON.parse(readFileSync(markerPath, "utf8"));
      if (parsed?.owner !== "aohys-local") {
        throw new Error(
          `Refusing to adopt state directory "${stateDir}": marker owner mismatch.`,
        );
      }
      if (
        typeof parsed?.root !== "string" ||
        canonicalPath(parsed.root) !== canonicalPath(ROOT)
      ) {
        throw new Error(
          `Refusing to adopt state directory "${stateDir}": marker belongs to a different checkout (${String(parsed?.root ?? "unknown")}).`,
        );
      }
    } else if (readdirSync(stateDir).length > 0) {
      throw new Error(
        `Refusing to adopt non-empty foreign directory "${stateDir}" without ${STATE_MARKER_FILE}. Point AOHYS_LOCAL_STATE_DIR to an empty or AOHYS-owned directory.`,
      );
    }
  }
  mkdir(stateDir);
  writePrivate(
    markerPath,
    `${JSON.stringify({ owner: "aohys-local", version: 1, root: ROOT }, null, 2)}\n`,
  );
}

export function assertOwnedStateDir(stateDir) {
  assertStateOutsideRepo(stateDir);
  const markerPath = join(stateDir, STATE_MARKER_FILE);
  if (!existsSync(markerPath)) {
    throw new Error(
      `Refusing destructive reset: "${stateDir}" does not contain ${STATE_MARKER_FILE} proving AOHYS local-state ownership.`,
    );
  }
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(markerPath, "utf8"));
  } catch {
    throw new Error(
      `Refusing destructive reset: "${stateDir}/${STATE_MARKER_FILE}" is unreadable.`,
    );
  }
  if (parsed?.owner !== "aohys-local") {
    throw new Error(
      `Refusing destructive reset: "${stateDir}" marker owner mismatch.`,
    );
  }
  if (
    typeof parsed?.root !== "string" ||
    canonicalPath(parsed.root) !== canonicalPath(ROOT)
  ) {
    throw new Error(
      `Refusing destructive reset: "${stateDir}" belongs to a different checkout (${String(parsed?.root ?? "unknown")}), not "${ROOT}".`,
    );
  }
}

export function warnInheritedCredentials(env = process.env) {
  const inherited = Object.keys(env)
    .filter((key) => CLOUD_ENV_PATTERN.test(key))
    .toSorted();
  if (inherited.length > 0) {
    warn(
      `ignoring inherited cloud/provider variables in hermetic child env: ${inherited.join(", ")}`,
    );
  }
}

export function prepareIsolatedHome() {
  const home = join(STATE_ROOT, "home");
  mkdir(home);
  return home;
}

export function childEnv(extra = {}) {
  const clean = {};
  for (const key of [
    "PATH",
    "HOME",
    "LANG",
    "LC_ALL",
    "TERM",
    "TMPDIR",
    "SHELL",
  ]) {
    const value =
      extra.HOME === undefined && key === "HOME"
        ? join(STATE_ROOT, "home")
        : process.env[key];
    if (value !== undefined) clean[key] = value;
  }
  clean.CI = "1";
  clean.AOHYS_ENV = "local";
  clean.AOHYS_LOCAL_DEV_AUTH = "true";
  return { ...clean, ...extra };
}

export async function withStateLock(stateDir, work) {
  mkdir(stateDir);
  const lockPath = join(stateDir, "state.lock");
  let fd;
  try {
    fd = openSync(lockPath, "wx");
  } catch {
    throw new Error(`state is busy (${lockPath} exists)`);
  }
  try {
    writeFileSync(fd, `${process.pid}\n`);
    return await work();
  } finally {
    closeSync(fd);
    rmSync(lockPath, { force: true });
  }
}

function backendAssetName() {
  const system = platform();
  const machine = arch();
  if (system === "darwin" && machine === "arm64") {
    return "convex-local-backend-aarch64-apple-darwin.zip";
  }
  if (system === "darwin" && machine === "x64") {
    return "convex-local-backend-x86_64-apple-darwin.zip";
  }
  if (system === "linux" && machine === "x64") {
    return "convex-local-backend-x86_64-unknown-linux-gnu.zip";
  }
  if (system === "linux" && machine === "arm64") {
    return "convex-local-backend-aarch64-unknown-linux-gnu.zip";
  }
  throw new Error(`unsupported local-backend platform ${system}/${machine}`);
}

export function ensureBackendBinary() {
  const dir = join(BINARY_CACHE, BACKEND_VERSION);
  const binary = join(dir, "convex-local-backend");
  if (existsSync(binary)) return binary;

  // Reuse an already-downloaded binary from sibling AO-Stack cache if available.
  for (const siblingCache of SIBLING_BINARY_CACHES) {
    const candidate = join(
      siblingCache,
      BACKEND_VERSION,
      "convex-local-backend",
    );
    if (existsSync(candidate)) {
      mkdir(dir);
      copyFileSync(candidate, binary);
      chmodSync(binary, 0o755);
      log(`reused cached Convex local backend binary from ${candidate}`);
      return binary;
    }
  }

  mkdir(dir);
  const asset = backendAssetName();
  const zipPath = join(dir, asset);
  const url = `https://github.com/get-convex/convex-backend/releases/download/${BACKEND_VERSION}/${asset}`;
  log(`downloading Convex local backend (${BACKEND_VERSION})...`);
  const sanitizedEnv = childEnv();
  const download = spawnSync("curl", ["-fsSL", url, "-o", zipPath], {
    stdio: "inherit",
    env: sanitizedEnv,
  });
  if (download.status !== 0) {
    throw new Error(`could not download Convex local backend from ${url}`);
  }
  const unzip = spawnSync("unzip", ["-o", zipPath, "-d", dir], {
    stdio: "inherit",
    env: sanitizedEnv,
  });
  if (unzip.status !== 0 || !existsSync(binary)) {
    throw new Error(`could not unpack Convex local backend at ${binary}`);
  }
  chmodSync(binary, 0o755);
  rmSync(zipPath, { force: true });
  return binary;
}

export function readGeneratedSecret(stateDir, name) {
  const target = join(stateDir, name);
  if (!existsSync(target)) {
    writePrivate(target, `${randomBytes(32).toString("hex")}\n`);
  }
  return readFileSync(target, "utf8").trim();
}

export function readInstanceSecret(stateDir) {
  return readGeneratedSecret(stateDir, "instance-secret");
}

export function readAdminKey(stateDir) {
  const target = join(stateDir, "admin-key.txt");
  if (existsSync(target)) {
    const existing = readFileSync(target, "utf8").trim();
    if (existing.includes("|")) return existing;
  }
  const keygen = spawnSync(
    ensureBackendBinary(),
    [
      "keygen",
      "admin-key",
      "--instance-name",
      INSTANCE_NAME,
      "--instance-secret",
      readInstanceSecret(stateDir),
    ],
    { encoding: "utf8", env: childEnv() },
  );
  if (keygen.status !== 0) {
    throw new Error(
      `admin key generation failed: ${(keygen.stderr ?? "").trim()}`,
    );
  }
  const key = keygen.stdout.trim();
  writePrivate(target, `${key}\n`);
  return key;
}

export function resolveBackendDir() {
  const packagesBackend = join(ROOT, "packages", "backend");
  if (existsSync(join(packagesBackend, "convex"))) {
    return { dir: packagesBackend, label: "packages/backend" };
  }
  const appsBackend = join(ROOT, "apps", "backend");
  if (existsSync(join(appsBackend, "convex"))) {
    return { dir: appsBackend, label: "apps/backend" };
  }
  throw new Error(
    "Convex backend workspace not found at packages/backend or apps/backend",
  );
}

export function buildLocalUrls(ports = DEFAULT_PORTS) {
  return {
    backend: `http://127.0.0.1:${ports.backend}`,
    site: `http://127.0.0.1:${ports.site}`,
    auth: `http://127.0.0.1:${ports.auth}`,
    public: `http://127.0.0.1:${ports.public}`,
    dashboard: `http://127.0.0.1:${ports.dashboard}`,
  };
}

export function buildLocalConvexEnv(ports = DEFAULT_PORTS) {
  const urls = buildLocalUrls(ports);
  return {
    AOHYS_ENV: "local",
    AOHYS_LOCAL_DEV_AUTH: "true",
    AOHYS_LOCAL_AUTH_URL: urls.auth,
    ADMIN_EMAIL: LOCAL_ADMIN_EMAIL,
    PUBLIC_SITE_URL: urls.public,
    BETTER_AUTH_URL: `${urls.public}/api/auth`,
    BETTER_AUTH_SECRET: LOCAL_BETTER_AUTH_SECRET,
    BETTER_AUTH_TRUSTED_ORIGINS: [
      `http://127.0.0.1:${ports.public}`,
      `http://localhost:${ports.public}`,
      `http://127.0.0.1:${ports.dashboard}`,
      `http://localhost:${ports.dashboard}`,
    ].join(","),
    GOOGLE_CLIENT_ID: "local-dev",
    GOOGLE_CLIENT_SECRET: "local-dev",
  };
}

export function buildSiteAppEnv(ports = DEFAULT_PORTS) {
  const urls = buildLocalUrls(ports);
  return childEnv({
    AOHYS_ENV: "local",
    AOHYS_LOCAL_DEV_AUTH: "true",
    AOHYS_LOCAL_AUTH_URL: urls.auth,
    ADMIN_EMAIL: LOCAL_ADMIN_EMAIL,
    PUBLIC_SITE_URL: urls.public,
    PUBLIC_CONTACT_ENDPOINT: `${urls.site}/contact`,
    CONVEX_URL: urls.backend,
    CONVEX_SITE_URL: urls.site,
    BETTER_AUTH_URL: `${urls.public}/api/auth`,
    BETTER_AUTH_TRUSTED_ORIGINS: `http://127.0.0.1:${ports.public},http://localhost:${ports.public}`,
    PORT: String(ports.public),
  });
}

export function buildDashboardAppEnv(ports = DEFAULT_PORTS) {
  const urls = buildLocalUrls(ports);
  return childEnv({
    AOHYS_ENV: "local",
    AOHYS_LOCAL_DEV_AUTH: "true",
    VITE_CONVEX_URL: urls.backend,
    VITE_CONVEX_SITE_URL: urls.site,
    VITE_LOCAL_DEV_AUTH: "true",
    VITE_LOCAL_AUTH_URL: urls.auth,
    PORT: String(ports.dashboard),
  });
}

export async function startAppServers(stateDir, ports = DEFAULT_PORTS) {
  const siteEnv = buildSiteAppEnv(ports);
  const dashboardEnv = buildDashboardAppEnv(ports);

  if (!processAlive(readProcessMeta(stateDir, "dashboard"))) {
    if (await probeOk(`http://127.0.0.1:${ports.dashboard}`)) {
      throw new Error(
        `port ${ports.dashboard} is already serving HTTP outside this local env`,
      );
    }
    const dash = startLoggedProcess(
      stateDir,
      "dashboard",
      "pnpm",
      [
        "--dir",
        "apps/dashboard",
        "exec",
        "vite",
        "--host",
        "127.0.0.1",
        "--port",
        String(ports.dashboard),
        "--strictPort",
      ],
      { cwd: ROOT, env: dashboardEnv },
    );
    await waitForHttp(
      `http://127.0.0.1:${ports.dashboard}`,
      30000,
      "dashboard Vite server",
      { logPath: dash.stderrLog },
    );
    log(
      `dashboard ready at http://127.0.0.1:${ports.dashboard} (pid ${dash.pid})`,
    );
  } else {
    log(
      `dashboard already running (pid ${readProcessMeta(stateDir, "dashboard").pid})`,
    );
  }

  if (!processAlive(readProcessMeta(stateDir, "public"))) {
    if (await probeOk(`http://127.0.0.1:${ports.public}`)) {
      throw new Error(
        `port ${ports.public} is already serving HTTP outside this local env`,
      );
    }
    const site = startLoggedProcess(
      stateDir,
      "public",
      "pnpm",
      [
        "--dir",
        "apps/site",
        "exec",
        "astro",
        "dev",
        "--host",
        "127.0.0.1",
        "--port",
        String(ports.public),
      ],
      { cwd: ROOT, env: siteEnv },
    );
    await waitForHttp(
      `http://127.0.0.1:${ports.public}`,
      30000,
      "public Astro site server",
      { logPath: site.stderrLog },
    );
    log(
      `public site ready at http://127.0.0.1:${ports.public} (pid ${site.pid})`,
    );
  } else {
    log(
      `public site already running (pid ${readProcessMeta(stateDir, "public").pid})`,
    );
  }
}

export async function stopAppServers(stateDir) {
  const stopped = [];
  for (const name of ["public", "dashboard"]) {
    if (await stopTrackedProcess(stateDir, name)) {
      stopped.push(name);
    }
  }
  return stopped;
}
