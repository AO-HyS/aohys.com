/**
 * Effect v4 execution boundary helpers for AOHYS Convex functions.
 *
 * Public functions continue to be constructed exclusively in `lib/functions.ts`
 * (`adminQuery`, `adminMutation`, `adminAction`), which delegate execution
 * through `runTransactionBoundary` (`mode: "transaction"`) and
 * `runActionBoundary` (`mode: "action"`). Internal tools use
 * `assertLocalToolEnvironment` to fail closed outside `AOHYS_ENV="local"`.
 */
import {
  createDomainError,
  forbiddenError,
  isDomainError,
  providerUnavailableError,
  type DomainError,
  type DomainErrorCode,
} from "@aohys/domain";
import { runBoundaryEffect } from "@aohys/effect-convex";
import { ConvexError } from "convex/values";
import { Effect } from "effect";
import { ConfirmedProviderFailure } from "../../src/dashboard-providers.js";

export type BoundaryResult<T> =
  | T
  | Promise<T>
  | Effect.Effect<T, unknown, never>;

function inferLegacyConvexErrorCode(message: string): DomainErrorCode {
  const lower = message.toLowerCase();
  if (
    lower.includes("authentication is required") ||
    lower.includes("not authenticated")
  ) {
    return "UNAUTHORIZED";
  }
  if (lower.includes("not allowed") || lower.includes("forbidden")) {
    return "FORBIDDEN";
  }
  if (lower.includes("not found") || lower.includes("missing")) {
    return "NOT_FOUND";
  }
  if (lower.includes("rate limit")) {
    return "RATE_LIMITED";
  }
  if (lower.includes("already exists") || lower.includes("conflict")) {
    return "CONFLICT";
  }
  if (
    lower.includes("cannot be public") ||
    lower.includes("does not belong") ||
    lower.includes("precondition")
  ) {
    return "PRECONDITION_FAILED";
  }
  return "VALIDATION_ERROR";
}

/**
 * Normalizes errors thrown inside handlers so typed `DomainError`s, legacy
 * string `ConvexError`s, and confirmed provider failures map to structured
 * `{ code, message }` boundary errors without leaking stack traces.
 */
export function normalizeBoundaryError(error: unknown): unknown {
  if (isDomainError(error)) {
    return error;
  }
  if (error instanceof ConvexError) {
    if (typeof error.data === "string") {
      return createDomainError(
        inferLegacyConvexErrorCode(error.data),
        error.data,
      );
    }
    return error;
  }
  if (error instanceof ConfirmedProviderFailure) {
    return providerUnavailableError(error.message);
  }
  return error;
}

export function toBoundaryEffect<T>(
  run: () => BoundaryResult<T>,
): Effect.Effect<T, unknown, never> {
  return Effect.suspend(() => {
    try {
      const result = run();
      if (Effect.isEffect(result)) {
        return (result as Effect.Effect<T, unknown, never>).pipe(
          Effect.mapError(normalizeBoundaryError),
        );
      }
      if (
        result !== null &&
        typeof result === "object" &&
        "then" in result &&
        typeof (result as PromiseLike<T>).then === "function"
      ) {
        return Effect.tryPromise({
          try: () => result as Promise<T>,
          catch: normalizeBoundaryError,
        });
      }
      return Effect.succeed(result as T);
    } catch (error) {
      return Effect.fail(normalizeBoundaryError(error));
    }
  });
}

/**
 * Runs a pure `@aohys/domain` Effect inside a Convex query or mutation,
 * converting `DomainError` failures to `ConvexError({ code, message })`.
 */
export async function runDomainEffect<A, E>(
  effect: Effect.Effect<A, E, never>,
): Promise<A> {
  return await runBoundaryEffect(effect, { mode: "transaction" });
}

/**
 * Runs a query or mutation handler body through the Effect v4 transaction
 * boundary (`mode: "transaction"`).
 */
export async function runTransactionBoundary<T>(
  run: () => BoundaryResult<T>,
): Promise<T> {
  return await runBoundaryEffect(toBoundaryEffect(run), {
    mode: "transaction",
  });
}

/**
 * Runs an action handler body through the Effect v4 action boundary
 * (`mode: "action"`).
 */
export async function runActionBoundary<T>(
  run: () => BoundaryResult<T>,
): Promise<T> {
  return await runBoundaryEffect(toBoundaryEffect(run), { mode: "action" });
}

/**
 * Fails closed with `FORBIDDEN` unless the deployment is explicitly local
 * (`AOHYS_ENV === "local"`).
 */
export function assertLocalToolEnvironment(): Effect.Effect<void, DomainError> {
  if (process.env.AOHYS_ENV !== "local") {
    return Effect.fail(
      forbiddenError(
        'Local-only Convex tool refused: AOHYS_ENV must be "local".',
      ),
    );
  }
  return Effect.void;
}
