// Self-hosted local Convex backend + local dev auth bridge lifecycle for AOHYS.
// Always binds to 127.0.0.1 with isolated state under ~/.cache/aohys-local/state/
// (or $AOHYS_LOCAL_STATE_DIR) and NEVER reads or writes any cloud Convex deployment.
import { spawnSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import {
  assertStateOutsideRepo,
  buildLocalConvexEnv,
  buildLocalUrls,
  childEnv,
  ensureBackendBinary,
  prepareIsolatedHome,
  readAdminKey,
  readInstanceSecret,
  resolveBackendDir,
} from "./hermetic.mjs";
import { probeOk, waitForHttp } from "./probes.mjs";
import {
  processAlive,
  readProcessMeta,
  startLoggedProcess,
  stopTrackedProcess,
} from "./processes.mjs";
import {
  DEFAULT_PORTS,
  INSTANCE_NAME,
  ROOT,
  envText,
  log,
  mkdir,
  writeJson,
  writePrivate,
} from "./util.mjs";

export function convexCliPath() {
  const { dir: backendDir } = resolveBackendDir();
  const localBin = join(backendDir, "node_modules", ".bin", "convex");
  if (existsSync(localBin)) return localBin;
  const rootBin = join(ROOT, "node_modules", ".bin", "convex");
  if (existsSync(rootBin)) return rootBin;
  throw new Error(
    "convex CLI binary not found; run `pnpm install` or `node scripts/local/cli.mjs prepare`",
  );
}

export function selfHostedEnv(backendUrl, adminKey, extra = {}) {
  return childEnv({
    CONVEX_SELF_HOSTED_URL: backendUrl,
    CONVEX_SELF_HOSTED_ADMIN_KEY: adminKey,
    ...extra,
  });
}

function runConvexCli(args, { backendUrl, adminKey, input, label }) {
  const { dir: backendDir } = resolveBackendDir();
  const cli = convexCliPath();
  const result = spawnSync(cli, args, {
    cwd: backendDir,
    env: selfHostedEnv(backendUrl, adminKey),
    input,
    encoding: "utf8",
    stdio:
      input === undefined
        ? ["ignore", "pipe", "pipe"]
        : ["pipe", "pipe", "pipe"],
    maxBuffer: 32 * 1024 * 1024,
  });
  if (result.error) {
    throw new Error(`${label} failed: ${result.error.message}`);
  }
  if (result.status !== 0) {
    const tail = `${result.stderr ?? ""}\n${result.stdout ?? ""}`
      .trim()
      .split("\n")
      .slice(-15)
      .join("\n");
    throw new Error(
      `${label} failed (exit ${String(result.status)}):\n${tail}`,
    );
  }
  return result.stdout ?? "";
}

export async function startLocalAuth(stateDir, ports = DEFAULT_PORTS) {
  assertStateOutsideRepo(stateDir);
  mkdir(stateDir);

  const existing = readProcessMeta(stateDir, "auth");
  if (processAlive(existing)) {
    log(`local auth bridge already running (pid ${existing.pid})`);
    return existing.pid;
  }

  const healthUrl = `http://127.0.0.1:${ports.auth}/health`;
  if (await probeOk(healthUrl)) {
    throw new Error(
      `port ${ports.auth} is already serving HTTP outside this local env`,
    );
  }

  const started = startLoggedProcess(
    stateDir,
    "auth",
    process.execPath,
    [
      join(ROOT, "scripts", "local", "local-auth.mjs"),
      "--host",
      "127.0.0.1",
      "--port",
      String(ports.auth),
      "--state-dir",
      stateDir,
    ],
    {
      cwd: ROOT,
      env: childEnv({
        AOHYS_ENV: "local",
        AOHYS_LOCAL_DEV_AUTH: "true",
      }),
    },
  );

  await waitForHttp(healthUrl, 10000, "local auth bridge", {
    strictOk: true,
    logPath: started.stderrLog,
  });
  log(
    `local auth bridge ready at http://127.0.0.1:${ports.auth} (pid ${started.pid})`,
  );
  return started.pid;
}

export async function startLocalBackend(stateDir, ports = DEFAULT_PORTS) {
  assertStateOutsideRepo(stateDir);
  mkdir(stateDir);
  prepareIsolatedHome();
  writeJson(join(stateDir, "ports.json"), ports);

  const binary = ensureBackendBinary();
  readAdminKey(stateDir);

  const existing = readProcessMeta(stateDir, "backend");
  if (processAlive(existing)) {
    log(`Convex local backend already running (pid ${existing.pid})`);
    return existing.pid;
  }

  const backendUrl = `http://127.0.0.1:${ports.backend}`;
  if (await probeOk(backendUrl)) {
    throw new Error(
      `port ${ports.backend} is already serving HTTP outside this local env`,
    );
  }

  const started = startLoggedProcess(
    stateDir,
    "backend",
    binary,
    [
      "--port",
      String(ports.backend),
      "--site-proxy-port",
      String(ports.site),
      "--instance-name",
      INSTANCE_NAME,
      "--instance-secret",
      readInstanceSecret(stateDir),
      "--local-storage",
      join(stateDir, "convex_local_storage"),
      "--disable-beacon",
      join(stateDir, "backend.sqlite3"),
    ],
    { cwd: stateDir, env: childEnv() },
  );

  await waitForHttp(backendUrl, 20000, "Convex local backend", {
    logPath: started.stderrLog,
  });
  log(
    `Convex local backend ready at ${backendUrl} (site proxy http://127.0.0.1:${ports.site}, pid ${started.pid})`,
  );
  return started.pid;
}

export function writeBackendEnvFile(stateDir, ports = DEFAULT_PORTS) {
  const urls = buildLocalUrls(ports);
  const adminKey = readAdminKey(stateDir);
  const envFile = join(stateDir, "backend.env.local");
  writePrivate(
    envFile,
    envText({
      CONVEX_SELF_HOSTED_URL: urls.backend,
      CONVEX_SELF_HOSTED_ADMIN_KEY: adminKey,
    }),
  );
  return { envFile, backendUrl: urls.backend, adminKey };
}

export function configureBackendEnv(stateDir, ports = DEFAULT_PORTS) {
  const { envFile, backendUrl, adminKey } = writeBackendEnvFile(
    stateDir,
    ports,
  );
  const runtimeVars = buildLocalConvexEnv(ports);

  for (const [key, value] of Object.entries(runtimeVars)) {
    runConvexCli(["env", "set", "--env-file", envFile, key], {
      backendUrl,
      adminKey,
      input: String(value),
      label: `convex env set ${key}`,
    });
  }
  log(
    `configured local Convex env (AOHYS_ENV=local, ADMIN_EMAIL=${runtimeVars.ADMIN_EMAIL}, AOHYS_LOCAL_AUTH_URL=${runtimeVars.AOHYS_LOCAL_AUTH_URL})`,
  );
}

export function pushBackendFunctions(stateDir, ports = DEFAULT_PORTS) {
  const { dir: backendDir, label: backendLabel } = resolveBackendDir();
  const { envFile, backendUrl, adminKey } = writeBackendEnvFile(
    stateDir,
    ports,
  );

  // Always configure deployment env before first push so auth/env validators resolve cleanly.
  configureBackendEnv(stateDir, ports);

  const generatedEnvLocal = join(backendDir, ".env.local");
  const hadGenerated = existsSync(generatedEnvLocal);
  try {
    runConvexCli(
      [
        "dev",
        "--once",
        "--typecheck",
        "disable",
        "--codegen",
        "disable",
        "--env-file",
        envFile,
      ],
      {
        backendUrl,
        adminKey,
        label: `convex dev --once (${backendLabel})`,
      },
    );
  } finally {
    if (!hadGenerated) rmSync(generatedEnvLocal, { force: true });
  }
  log(`pushed ${backendLabel} functions to ${backendUrl}`);
}

export function runLocalConvex(stateDir, ports, functionName, args = {}) {
  const { envFile, backendUrl, adminKey } = writeBackendEnvFile(
    stateDir,
    ports,
  );
  const stdout = runConvexCli(
    [
      "run",
      "--typecheck",
      "disable",
      "--codegen",
      "disable",
      "--env-file",
      envFile,
      functionName,
      JSON.stringify(args),
    ],
    {
      backendUrl,
      adminKey,
      label: `convex run ${functionName}`,
    },
  );
  const trimmed = stdout.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return trimmed;
  }
}

export async function stopBackendAndAuth(stateDir) {
  const stopped = [];
  for (const name of ["backend", "auth"]) {
    if (await stopTrackedProcess(stateDir, name)) {
      stopped.push(name);
    }
  }
  return stopped;
}
