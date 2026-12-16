#!/usr/bin/env node
// AOHYS hermetic local environment CLI.
//
// Commands:
//   prepare                              Verify/cache Convex local backend binary & mark state dir
//   up [--with-apps] [--backend-only]    Start local auth bridge + self-hosted Convex backend,
//      [--no-seed]                       configure local env, push functions, and seed fixtures
//   seed [--reset]                       Invoke tools/seedLocal:seedAll on the local Convex backend
//   status [--json]                      Report running state, URLs, PIDs, Convex health, active persona
//   down [--reset]                       Stop owned PIDs from manifest (--reset requires ownership marker)
//   persona [admin|unauthorized|anonymous]
//                                        Inspect or switch active persona on the local auth bridge
//   token [--persona admin|unauthorized] Mint a real RS256 JWT from the local auth bridge
import { spawnSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import {
  pushBackendFunctions,
  startLocalAuth,
  startLocalBackend,
  stopBackendAndAuth,
} from "./backend.mjs";
import {
  assertOwnedStateDir,
  assertStateOutsideRepo,
  buildLocalUrls,
  childEnv,
  ensureBackendBinary,
  mainStateDir,
  markOwnedStateDir,
  prepareIsolatedHome,
  resolveBackendDir,
  startAppServers,
  stopAppServers,
  warnInheritedCredentials,
  withStateLock,
} from "./hermetic.mjs";
import { probeJson, probeOk } from "./probes.mjs";
import { listTrackedProcesses } from "./processes.mjs";
import { seedLocalBackend } from "./seed-fixtures.mjs";
import { DEFAULT_PORTS, ROOT, STATE_MARKER_FILE, log, warn } from "./util.mjs";

function usage() {
  console.log(`AOHYS Hermetic Local Environment

Usage:
  node scripts/local/cli.mjs prepare
  node scripts/local/cli.mjs up [--with-apps] [--backend-only] [--no-seed]
  node scripts/local/cli.mjs seed [--reset]
  node scripts/local/cli.mjs status [--json]
  node scripts/local/cli.mjs down [--reset]
  node scripts/local/cli.mjs persona [admin|unauthorized|anonymous]
  node scripts/local/cli.mjs token [--persona admin|unauthorized]

Ports (loopback only, overridable via AOHYS_LOCAL_*_PORT):
  Convex backend : http://127.0.0.1:${DEFAULT_PORTS.backend}
  Convex site    : http://127.0.0.1:${DEFAULT_PORTS.site}
  Local auth     : http://127.0.0.1:${DEFAULT_PORTS.auth}
  Public site    : http://127.0.0.1:${DEFAULT_PORTS.public}  (--with-apps)
  Dashboard SPA  : http://127.0.0.1:${DEFAULT_PORTS.dashboard}  (--with-apps)

State directory:
  $AOHYS_LOCAL_STATE_DIR or ~/.cache/aohys-local/state/<checkout-hash>
  Ownership marker required for --reset: ${STATE_MARKER_FILE}`);
}

function parseArgs(argv) {
  const first = argv[0] ?? "help";
  const out = {
    command: first.startsWith("-") ? "help" : first,
    withApps: false,
    backendOnly: false,
    noSeed: false,
    reset: false,
    json: false,
    persona: null,
    help: false,
  };
  const start = first.startsWith("-") ? 0 : 1;
  for (let index = start; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === "--with-apps") out.withApps = true;
    else if (token === "--backend-only" || token === "--backend")
      out.backendOnly = true;
    else if (token === "--no-seed") out.noSeed = true;
    else if (token === "--reset") out.reset = true;
    else if (token === "--json") out.json = true;
    else if (token === "--persona") out.persona = argv[++index] ?? null;
    else if (token === "--help" || token === "-h") out.help = true;
    else if (
      out.command === "persona" &&
      !token.startsWith("-") &&
      !out.persona
    )
      out.persona = token;
    else throw new Error(`unknown argument: ${token}`);
  }
  return out;
}

async function cmdPrepare() {
  const stateDir = mainStateDir();
  assertStateOutsideRepo(stateDir);
  markOwnedStateDir(stateDir);
  prepareIsolatedHome();
  const binary = ensureBackendBinary();
  log(`prepared hermetic state at ${stateDir} (marker: ${STATE_MARKER_FILE})`);
  log(`Convex local backend binary cached at ${binary}`);

  if (!existsSync(`${ROOT}/node_modules`)) {
    log(
      "installing workspace dependencies (frozen lockfile, prefer offline)...",
    );
    const install = spawnSync(
      "pnpm",
      ["install", "--frozen-lockfile", "--prefer-offline", "--ignore-scripts"],
      { cwd: ROOT, env: childEnv(), stdio: "inherit" },
    );
    if (install.status !== 0) {
      throw new Error(`pnpm install failed (exit ${String(install.status)})`);
    }
  }
}

async function cmdUp(args) {
  const stateDir = mainStateDir();
  const ports = DEFAULT_PORTS;
  const { label: backendLabel } = resolveBackendDir();
  markOwnedStateDir(stateDir);

  await withStateLock(stateDir, async () => {
    await startLocalAuth(stateDir, ports);
    await startLocalBackend(stateDir, ports);
    pushBackendFunctions(stateDir, ports);

    if (!args.noSeed) {
      try {
        seedLocalBackend({ stateDir, ports, reset: false });
      } catch (error) {
        warn(
          `seed did not complete (implement tools/seedLocal:seedAll in ${backendLabel} if pending): ${error.message.split("\n")[0]}`,
        );
      }
    }

    if (args.withApps && !args.backendOnly) {
      await startAppServers(stateDir, ports);
    }
  });

  const urls = buildLocalUrls(ports);
  log("local environment is up:");
  log(`  Convex backend : ${urls.backend}`);
  log(`  Convex site    : ${urls.site}`);
  log(
    `  Local auth     : ${urls.auth} (personas: admin | unauthorized | anonymous)`,
  );
  if (args.withApps && !args.backendOnly) {
    log(`  Public site    : ${urls.public}`);
    log(`  Dashboard SPA  : ${urls.dashboard}`);
  }
}

async function cmdSeed(args) {
  const stateDir = mainStateDir();
  assertOwnedStateDir(stateDir);
  const ports = DEFAULT_PORTS;
  await withStateLock(stateDir, async () => {
    seedLocalBackend({ stateDir, ports, reset: args.reset });
  });
}

async function cmdStatus(args) {
  const stateDir = mainStateDir();
  const ports = DEFAULT_PORTS;
  const urls = buildLocalUrls(ports);
  const processes = listTrackedProcesses(stateDir);
  const byName = Object.fromEntries(processes.map((proc) => [proc.name, proc]));

  const [authHealth, backendOk, siteOk, publicOk, dashboardOk] =
    await Promise.all([
      probeJson(`${urls.auth}/health`),
      probeOk(urls.backend),
      probeOk(urls.site),
      probeOk(urls.public),
      probeOk(urls.dashboard),
    ]);

  const summary = {
    stateDir,
    managedMarker: existsSync(`${stateDir}/${STATE_MARKER_FILE}`),
    activePersona: authHealth?.activePersona ?? null,
    activeAccount: authHealth?.account ?? null,
    services: {
      auth: {
        url: urls.auth,
        pid: byName.auth?.pid ?? null,
        alive: byName.auth?.alive ?? false,
        httpOk: Boolean(authHealth?.status === "ok"),
      },
      backend: {
        url: urls.backend,
        siteUrl: urls.site,
        pid: byName.backend?.pid ?? null,
        alive: byName.backend?.alive ?? false,
        httpOk: backendOk,
        siteHttpOk: siteOk,
      },
      public: {
        url: urls.public,
        pid: byName.public?.pid ?? null,
        alive: byName.public?.alive ?? false,
        httpOk: publicOk,
      },
      dashboard: {
        url: urls.dashboard,
        pid: byName.dashboard?.pid ?? null,
        alive: byName.dashboard?.alive ?? false,
        httpOk: dashboardOk,
      },
    },
  };

  if (args.json) {
    console.log(JSON.stringify(summary, null, 2));
    return;
  }

  log(`state dir: ${stateDir}`);
  log(
    `active persona: ${summary.activePersona ?? "offline"}${summary.activeAccount?.email ? ` (${summary.activeAccount.email})` : ""}`,
  );
  for (const [name, info] of Object.entries(summary.services)) {
    const pidLabel = info.pid
      ? `pid ${info.pid} (${info.alive ? "alive" : "dead"})`
      : "not tracked";
    const httpLabel = info.httpOk ? "http ok" : "not answering";
    const extra =
      name === "backend"
        ? ` [site proxy: ${info.siteHttpOk ? "ok" : "not answering"}]`
        : "";
    log(
      `  ${name.padEnd(10)} ${info.url.padEnd(24)} ${pidLabel.padEnd(22)} ${httpLabel}${extra}`,
    );
  }
}

async function cmdDown(args) {
  const stateDir = mainStateDir();
  assertStateOutsideRepo(stateDir);
  if (existsSync(stateDir)) {
    assertOwnedStateDir(stateDir);
  } else if (args.reset) {
    assertOwnedStateDir(stateDir);
  }
  const stoppedApps = await stopAppServers(stateDir);
  const stoppedCore = await stopBackendAndAuth(stateDir);
  const stopped = [...stoppedApps, ...stoppedCore];
  if (stopped.length > 0) {
    log(`stopped: ${stopped.join(", ")}`);
  } else {
    log("no tracked local processes were running");
  }

  if (args.reset) {
    assertOwnedStateDir(stateDir);
    rmSync(stateDir, { recursive: true, force: true });
    log(`reset local state directory: ${stateDir}`);
  }
}

async function cmdPersona(args) {
  const urls = buildLocalUrls(DEFAULT_PORTS);
  if (!args.persona) {
    const response = await fetch(`${urls.auth}/__local/persona`);
    const body = await response.json().catch(() => null);
    if (!response.ok || !body) {
      throw new Error(
        `failed to read active persona from ${urls.auth}/__local/persona (status ${response.status})`,
      );
    }
    console.log(JSON.stringify(body, null, 2));
    return;
  }

  const response = await fetch(`${urls.auth}/__local/persona`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ persona: args.persona }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.ok) {
    throw new Error(
      `failed to switch persona to "${args.persona}": ${body?.error ?? response.status}`,
    );
  }
  log(
    `switched active persona to "${body.persona}" (${body.account?.email ?? "unauthenticated"})`,
  );
}

async function cmdToken(args) {
  const urls = buildLocalUrls(DEFAULT_PORTS);
  const persona = args.persona ?? "admin";
  const response = await fetch(
    `${urls.auth}/token?persona=${encodeURIComponent(persona)}`,
  );
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.token) {
    throw new Error(
      `failed to mint token for persona "${persona}": ${body?.error ?? response.status}`,
    );
  }
  console.log(body.token);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || args.command === "help") {
    usage();
    return;
  }
  warnInheritedCredentials();

  if (args.command === "prepare") await cmdPrepare();
  else if (args.command === "up") await cmdUp(args);
  else if (args.command === "seed") await cmdSeed(args);
  else if (args.command === "status") await cmdStatus(args);
  else if (args.command === "down") await cmdDown(args);
  else if (args.command === "persona") await cmdPersona(args);
  else if (args.command === "token") await cmdToken(args);
  else throw new Error(`unknown command: ${args.command}`);
}

main().catch((error) => {
  console.error(`[local] ERROR: ${error.message}`);
  process.exitCode = 1;
});
