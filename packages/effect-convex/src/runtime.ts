import { type DomainError } from "@aohys/domain";
import {
  Cause,
  Context,
  Effect,
  Exit,
  Option,
  Scheduler,
  type Schema,
} from "effect";

import { decodeStrict, encodeStrict } from "./decode.js";
import { toBoundaryConvexError, toHttpErrorResponse } from "./errors.js";

/**
 * - `transaction`: Convex queries and mutations; disables timer-based scheduler yields.
 * - `action`: Convex actions and HTTP actions; uses the standard scheduler.
 */
export type ExecutionMode = "transaction" | "action";

export interface RunBoundaryOptions<R = never> {
  readonly mode?: ExecutionMode;
  readonly context?: Context.Context<R>;
}

function runToExit<A, E, R>(
  effect: Effect.Effect<A, E, R>,
  mode: ExecutionMode,
  context: Context.Context<R>,
): Promise<Exit.Exit<A, E>> {
  if (mode === "action") {
    return Effect.runPromiseExitWith(context)(effect);
  }

  const transactionContext = Context.add(
    context,
    Scheduler.PreventSchedulerYield,
    true,
  );
  return Effect.runPromiseExitWith(transactionContext)(effect, {
    scheduler: new Scheduler.MixedScheduler("sync"),
  });
}

/**
 * Runs an Effect v4 program at a Convex boundary (query, mutation, or action),
 * translating typed or untyped failures into `ConvexError({ code, message })`
 * without leaking stack traces or internal details.
 */
export async function runBoundaryEffect<A, E>(
  effect: Effect.Effect<A, E, never>,
  options?: { readonly mode?: ExecutionMode },
): Promise<A>;
export async function runBoundaryEffect<A, E, R>(
  effect: Effect.Effect<A, E, R>,
  options: {
    readonly mode?: ExecutionMode;
    readonly context: Context.Context<R>;
  },
): Promise<A>;
export async function runBoundaryEffect<A, E, R = never>(
  effect: Effect.Effect<A, E, R>,
  options?: RunBoundaryOptions<R>,
): Promise<A> {
  const mode = options?.mode ?? "transaction";
  const context = (options?.context ?? Context.empty()) as Context.Context<R>;
  const exit = await runToExit(effect, mode, context);

  if (Exit.isSuccess(exit)) {
    return exit.value;
  }

  const failure = Cause.findErrorOption(exit.cause);
  if (Option.isSome(failure)) {
    throw toBoundaryConvexError(failure.value);
  }

  throw toBoundaryConvexError(Cause.squash(exit.cause));
}

/**
 * Decodes `rawArgs` strictly with Effect Schema and executes the boundary Effect.
 */
export async function runDecodedBoundaryEffect<A, I, B, E>(config: {
  readonly argsSchema: Schema.Codec<A, I>;
  readonly rawArgs: unknown;
  readonly mode?: ExecutionMode;
  readonly run: (args: A) => Effect.Effect<B, E | DomainError, never>;
}): Promise<B> {
  const program = decodeStrict(config.argsSchema, config.rawArgs).pipe(
    Effect.flatMap(config.run),
  );
  return runBoundaryEffect(
    program,
    config.mode !== undefined ? { mode: config.mode } : undefined,
  );
}

/**
 * Same as `runDecodedBoundaryEffect`, while also validating and encoding output.
 */
export async function runCodecBoundaryEffect<A, I, B, O, E>(config: {
  readonly argsSchema: Schema.Codec<A, I>;
  readonly returnsSchema: Schema.Codec<B, O>;
  readonly rawArgs: unknown;
  readonly mode?: ExecutionMode;
  readonly run: (args: A) => Effect.Effect<B, E | DomainError, never>;
}): Promise<O> {
  const program = decodeStrict(config.argsSchema, config.rawArgs).pipe(
    Effect.flatMap(config.run),
    Effect.flatMap((result) => encodeStrict(config.returnsSchema, result)),
  );
  return runBoundaryEffect(
    program,
    config.mode !== undefined ? { mode: config.mode } : undefined,
  );
}

export interface RunHttpBoundaryOptions {
  readonly status?: number;
  readonly headers?: HeadersInit;
  readonly onSuccess?: (value: never) => Response;
}

/**
 * Executes an Effect v4 program inside a Convex HTTP Action and returns a clean
 * JSON `Response` for both success and typed domain failures.
 */
export async function runHttpBoundaryEffect<A, E>(
  effect: Effect.Effect<A, E, never>,
  options?: {
    readonly status?: number;
    readonly headers?: HeadersInit;
    readonly onSuccess?: (value: A) => Response;
  },
): Promise<Response> {
  const exit = await runToExit(effect, "action", Context.empty());

  if (Exit.isSuccess(exit)) {
    if (options?.onSuccess) {
      return options.onSuccess(exit.value);
    }
    const headers = new Headers(options?.headers);
    headers.set("Content-Type", "application/json; charset=utf-8");
    return new Response(JSON.stringify(exit.value), {
      status: options?.status ?? 200,
      headers,
    });
  }

  const failure = Cause.findErrorOption(exit.cause);
  if (Option.isSome(failure)) {
    return toHttpErrorResponse(failure.value, options?.headers);
  }

  return toHttpErrorResponse(Cause.squash(exit.cause), options?.headers);
}
