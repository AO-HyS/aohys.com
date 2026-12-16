// Managed process ledger: tracks every spawned local service by PID, metadata, and PID manifest.
// Teardown strictly targets owned PIDs recorded in stateDir — never signals unowned processes.
import { spawn, spawnSync } from "node:child_process";
import {
  closeSync,
  existsSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";
import {
  PID_MANIFEST_FILE,
  mkdir,
  pause,
  writeJson,
  writePrivate,
} from "./util.mjs";

function manifestPath(stateDir) {
  return join(stateDir, PID_MANIFEST_FILE);
}

export function readPidManifest(stateDir) {
  try {
    const parsed = JSON.parse(readFileSync(manifestPath(stateDir), "utf8"));
    if (parsed && typeof parsed === "object" && parsed.processes) {
      return parsed;
    }
    return { owner: "aohys-local", updatedAt: null, processes: {} };
  } catch {
    return { owner: "aohys-local", updatedAt: null, processes: {} };
  }
}

function writePidManifest(stateDir, processes) {
  writeJson(manifestPath(stateDir), {
    owner: "aohys-local",
    updatedAt: new Date().toISOString(),
    processes,
  });
}

const PS_BINARY = existsSync("/bin/ps") ? "/bin/ps" : "ps";

function readOsProcessIdentity(pid) {
  const result = spawnSync(
    PS_BINARY,
    ["-p", String(pid), "-o", "lstart=", "-o", "command="],
    { encoding: "utf8", env: { PATH: "/usr/bin:/bin", LC_ALL: "C" } },
  );
  if (result.status !== 0) return null;
  const raw = (result.stdout ?? "").trim();
  if (!raw) return null;
  // macOS/Linux `lstart` is 5 whitespace-separated tokens: "Tue Dec 16 00:35:00 2026"
  const match = raw.match(
    /^([A-Z][a-z]{2}\s+[A-Z][a-z]{2}\s+\d+\s+\d{2}:\d{2}:\d{2}\s+\d{4})\s+(.*)$/,
  );
  if (!match) {
    return { osStartedAt: null, osCommand: raw };
  }
  return { osStartedAt: match[1].trim(), osCommand: match[2].trim() };
}

const EXPECTED_COMMAND_TOKENS = {
  backend: ["convex-local-backend"],
  auth: ["local-auth.mjs"],
  "local-auth": ["local-auth.mjs"],
  dashboard: ["apps/dashboard", "vite"],
  public: ["apps/site", "astro", "wrangler"],
  site: ["apps/site", "astro", "wrangler"],
};

function matchesExpectedCommand(meta, osCommand) {
  if (!osCommand) return false;
  if (typeof meta.osCommand === "string" && osCommand === meta.osCommand) {
    return true;
  }
  const tokens = EXPECTED_COMMAND_TOKENS[meta.name];
  if (Array.isArray(tokens)) {
    return tokens.some((token) => osCommand.includes(token));
  }
  return false;
}

export function startLoggedProcess(
  stateDir,
  name,
  command,
  args,
  options = {},
) {
  mkdir(join(stateDir, "logs"));
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const stdoutLog = join(stateDir, "logs", `${name}-${stamp}.log`);
  const stderrLog = join(stateDir, "logs", `${name}-${stamp}.err.log`);
  const stdoutFd = openSync(stdoutLog, "a");
  const stderrFd = openSync(stderrLog, "a");

  const child = spawn(command, args, {
    cwd: options.cwd ?? process.cwd(),
    env: options.env ?? process.env,
    stdio: ["ignore", stdoutFd, stderrFd],
    detached: true,
  });
  closeSync(stdoutFd);
  closeSync(stderrFd);
  child.unref();

  if (typeof child.pid !== "number") {
    throw new Error(`failed to spawn ${name} (${command})`);
  }

  const osIdentity = readOsProcessIdentity(child.pid);
  const meta = {
    pid: child.pid,
    name,
    marker: `aohys-local:${name}:${child.pid}`,
    command,
    args,
    startedAt: Date.now(),
    osStartedAt: osIdentity?.osStartedAt ?? null,
    osCommand: osIdentity?.osCommand ?? null,
    stdoutLog,
    stderrLog,
  };

  writePrivate(join(stateDir, `${name}.pid`), `${child.pid}\n`);
  writeJson(join(stateDir, `${name}.meta.json`), meta);

  const manifest = readPidManifest(stateDir);
  manifest.processes[name] = {
    pid: child.pid,
    marker: meta.marker,
    command,
    args,
    startedAt: meta.startedAt,
    osStartedAt: meta.osStartedAt,
    osCommand: meta.osCommand,
    stdoutLog,
    stderrLog,
  };
  writePidManifest(stateDir, manifest.processes);

  return { pid: child.pid, stdoutLog, stderrLog };
}

export function readProcessMeta(stateDir, name) {
  try {
    const meta = JSON.parse(
      readFileSync(join(stateDir, `${name}.meta.json`), "utf8"),
    );
    if (typeof meta?.pid === "number") return meta;
  } catch {
    // Fall back to consolidated manifest if individual meta file is absent.
  }

  const manifest = readPidManifest(stateDir);
  const entry = manifest.processes?.[name];
  return typeof entry?.pid === "number" ? { name, ...entry } : null;
}

export function processAlive(meta) {
  if (!meta || typeof meta.pid !== "number") return false;
  if (typeof meta.osStartedAt !== "string" || meta.osStartedAt.length === 0) {
    return false;
  }
  try {
    process.kill(meta.pid, 0);
  } catch {
    return false;
  }
  const live = readOsProcessIdentity(meta.pid);
  if (!live || !live.osStartedAt || live.osStartedAt !== meta.osStartedAt) {
    return false;
  }
  return matchesExpectedCommand(meta, live.osCommand);
}

function sendSignalToOwnedProcess(pid, signal) {
  try {
    process.kill(-pid, signal);
    return true;
  } catch {
    try {
      process.kill(pid, signal);
      return true;
    } catch {
      return false;
    }
  }
}

export async function stopTrackedProcess(stateDir, name, signal = "SIGTERM") {
  const meta = readProcessMeta(stateDir, name);
  if (!meta) return false;

  const wasAlive = processAlive(meta);
  if (wasAlive) {
    sendSignalToOwnedProcess(meta.pid, signal);
    const deadline = Date.now() + 5000;
    while (processAlive(meta) && Date.now() < deadline) {
      await pause(100);
    }
    if (processAlive(meta)) {
      sendSignalToOwnedProcess(meta.pid, "SIGKILL");
      const killDeadline = Date.now() + 2000;
      while (processAlive(meta) && Date.now() < killDeadline) {
        await pause(100);
      }
    }
  }

  rmSync(join(stateDir, `${name}.pid`), { force: true });
  rmSync(join(stateDir, `${name}.meta.json`), { force: true });

  const manifest = readPidManifest(stateDir);
  if (manifest.processes && name in manifest.processes) {
    delete manifest.processes[name];
    writePidManifest(stateDir, manifest.processes);
  }

  return wasAlive;
}

export function listTrackedProcesses(stateDir) {
  if (!existsSync(stateDir)) return [];
  const names = new Set();

  for (const file of readdirSync(stateDir)) {
    if (!file.endsWith(".meta.json")) continue;
    names.add(file.slice(0, -".meta.json".length));
  }

  const manifest = readPidManifest(stateDir);
  for (const name of Object.keys(manifest.processes ?? {})) {
    names.add(name);
  }

  const out = [];
  for (const name of names) {
    const meta = readProcessMeta(stateDir, name);
    if (meta) out.push({ name, ...meta, alive: processAlive(meta) });
  }
  return out.toSorted((a, b) => a.name.localeCompare(b.name));
}
