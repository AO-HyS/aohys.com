// Bounded HTTP health probes for AOHYS's local hermetic services.
import { pause } from "./util.mjs";

export async function probeOk(
  url,
  timeoutMs = 2500,
  { strictOk = false } = {},
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      redirect: "manual",
    });
    return strictOk
      ? response.status >= 200 && response.status < 300
      : response.status >= 200 && response.status < 500;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function probeJson(url, timeoutMs = 2500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      redirect: "manual",
    });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function waitForHttp(
  url,
  timeoutMs,
  label,
  { strictOk = false, logPath = null } = {},
) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await probeOk(url, 2000, { strictOk })) return;
    await pause(150);
  }
  const logHint = logPath ? ` (see logs: ${logPath})` : "";
  throw new Error(
    `${label}: ${url} did not answer within ${Math.round(timeoutMs / 1000)}s${logHint}`,
  );
}
