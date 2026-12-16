// Managed process ledger: tracks every spawned local service by PID, metadata, and PID manifest.
// Teardown strictly targets owned PIDs recorded in stateDir — never signals unowned processes.
import { spawn } from "node:child_process";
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

  const meta = {
    pid: child.pid,
    name,
    marker: `aohys-local:${name}:${child.pid}`,
    command,
    args,
    startedAt: Date.now(),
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
    startedAt: meta.startedAt,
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
  try {
    process.kill(meta.pid, 0);
    return true;
  } catch {
    return false;
  }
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
