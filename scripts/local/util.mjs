// Shared filesystem, port, and formatting helpers for AOHYS's hermetic local environment.
import { createHash } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(fileURLToPath(new URL("../..", import.meta.url)));

export const STATE_ROOT =
  process.env.AOHYS_LOCAL_ROOT?.trim() ||
  join(homedir(), ".cache", "aohys-local");

export const STATE_DIR_BASE = join(STATE_ROOT, "state");

export const BINARY_CACHE =
  process.env.AOHYS_LOCAL_BINARY_CACHE?.trim() ||
  join(homedir(), ".cache", "convex-local-backend");

// Reuse an existing local backend binary cached by sibling AO-Stack repositories when present.
export const SIBLING_BINARY_CACHES = Object.freeze([
  join(homedir(), ".cache", "casa-roca", "local", "binaries"),
]);

export const DEFAULT_PORTS = Object.freeze({
  backend: Number(process.env.AOHYS_LOCAL_BACKEND_PORT ?? 3210),
  site: Number(process.env.AOHYS_LOCAL_SITE_PORT ?? 3211),
  auth: Number(process.env.AOHYS_LOCAL_AUTH_PORT ?? 3219),
  public: Number(process.env.AOHYS_LOCAL_PUBLIC_PORT ?? 4321),
  dashboard: Number(process.env.AOHYS_LOCAL_DASHBOARD_PORT ?? 5173),
});

export const BACKEND_VERSION = "precompiled-2026-10-22-1447815";
export const INSTANCE_NAME = "aohys-local";
export const STATE_MARKER_FILE = ".aohys-local-managed";
export const PID_MANIFEST_FILE = "pids.json";

export function mkdir(targetPath) {
  mkdirSync(targetPath, { recursive: true });
}

export function writePrivate(targetPath, text) {
  mkdir(dirname(targetPath));
  writeFileSync(targetPath, text, { encoding: "utf8", mode: 0o600 });
  chmodSync(targetPath, 0o600);
}

export function readJson(targetPath) {
  return JSON.parse(readFileSync(targetPath, "utf8"));
}

export function writeJson(targetPath, value) {
  writePrivate(targetPath, `${JSON.stringify(value, null, 2)}\n`);
}

export function canonicalPath(targetPath) {
  const absolute = resolve(targetPath);
  return existsSync(absolute) ? realpathSync(absolute) : absolute;
}

export function rootShaOf(repoPath = ROOT) {
  try {
    return createHash("sha256")
      .update(realpathSync(repoPath))
      .digest("hex")
      .slice(0, 16);
  } catch {
    return "default";
  }
}

export function readEnvFile(targetPath) {
  const values = {};
  let text = "";
  try {
    text = readFileSync(targetPath, "utf8");
  } catch {
    return values;
  }
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const match = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(trimmed);
    if (!match) continue;
    let value = match[2];
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[match[1]] = value;
  }
  return values;
}

export function envText(values) {
  return `${Object.entries(values)
    .map(([key, value]) => `${key}=${String(value)}`)
    .join("\n")}\n`;
}

export function pause(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

export async function pauseUntil(deadlineMs, check, errorMessage) {
  while (Date.now() < deadlineMs) {
    if (await check()) return;
    await pause(150);
  }
  throw new Error(errorMessage);
}

export function log(message) {
  console.log(`[local] ${message}`);
}

export function warn(message) {
  console.warn(`[local] WARN: ${message}`);
}
