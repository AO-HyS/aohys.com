import { ConvexError } from "convex/values";
import type { DomainErrorCode } from "@aohys/domain/errors";

export interface TypedConvexErrorPayload {
  readonly code?: DomainErrorCode;
  readonly message: string;
}

function nonEmptyString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function readMessageFromErrorData(data: unknown): string | undefined {
  const direct = nonEmptyString(data);
  if (direct) return direct;

  if (typeof data !== "object" || data === null) return undefined;
  const record = data as Record<string, unknown>;
  return nonEmptyString(record.message) ?? nonEmptyString(record.publicMessage);
}

function readCodeFromErrorData(data: unknown): string | undefined {
  if (typeof data !== "object" || data === null) return undefined;
  const record = data as Record<string, unknown>;
  return nonEmptyString(record.code);
}

function parseEmbeddedConvexErrorMessage(
  rawMessage: string,
): string | undefined {
  const marker = "Uncaught ConvexError:";
  const markerIndex = rawMessage.indexOf(marker);
  if (markerIndex === -1) return undefined;

  const remainder = rawMessage.slice(markerIndex + marker.length).trim();
  const firstLine = remainder.split("\n", 1)[0]?.trim() ?? "";
  if (!firstLine) return undefined;

  try {
    const parsed: unknown = JSON.parse(firstLine);
    return readMessageFromErrorData(parsed);
  } catch {
    return undefined;
  }
}

export function getConvexErrorCode(error: unknown): string | undefined {
  if (error instanceof ConvexError) {
    return readCodeFromErrorData(error.data);
  }
  if (typeof error === "object" && error !== null && "data" in error) {
    return readCodeFromErrorData((error as { data?: unknown }).data);
  }
  return undefined;
}

/**
 * Formats Convex mutation/action errors (including typed
 * `ConvexError({ code, message })` from `@aohys/effect-convex`) into clean
 * operator-facing copy without exposing serialized JSON or server stack traces.
 */
export function formatConvexErrorMessage(
  error: unknown,
  fallback: string,
): string {
  if (error instanceof ConvexError) {
    return readMessageFromErrorData(error.data) ?? fallback;
  }

  if (typeof error === "object" && error !== null && "data" in error) {
    const fromData = readMessageFromErrorData(
      (error as { data?: unknown }).data,
    );
    if (fromData) return fromData;
  }

  if (error instanceof Error) {
    const embedded = parseEmbeddedConvexErrorMessage(error.message);
    if (embedded) return embedded;

    const trimmed = nonEmptyString(error.message);
    if (!trimmed) return fallback;

    // Never expose raw Convex transport wrappers, request IDs, or server stacks.
    if (
      trimmed.startsWith("[CONVEX ") ||
      trimmed.includes("Server Error") ||
      trimmed.includes("\n    at ")
    ) {
      return fallback;
    }

    return trimmed;
  }

  return fallback;
}
