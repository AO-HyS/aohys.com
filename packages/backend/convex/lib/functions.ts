import type {
  RegisteredAction,
  RegisteredMutation,
  RegisteredQuery,
  ReturnValueForOptionalValidator,
} from "convex/server";
import type {
  GenericValidator,
  ObjectType,
  PropertyValidators,
} from "convex/values";
import { internal } from "../_generated/api.js";
import {
  action,
  mutation,
  query,
  type ActionCtx,
  type MutationCtx,
  type QueryCtx,
} from "../_generated/server.js";
import { requireAdmin, type AdminUser } from "../auth.js";
import { auditTarget, insertAuditEvent, sessionActor } from "./audit.js";
import {
  runActionBoundary,
  runTransactionBoundary,
  type BoundaryResult,
} from "./boundary.js";

// The only public Convex builders. Each resolves the dashboard operator
// through requireAdmin before the handler runs and exposes it as ctx.admin;
// a client-supplied actor is never authority. Execution runs inside the
// Effect v4 boundary (`transaction` for queries/mutations, `action` for
// actions) so DomainError failures convert cleanly to ConvexError({ code,
// message }). Mutations append a committed audit event in the same transaction
// as their write; actions append attempted before the handler and succeeded
// after it, and expose ctx.auditCorrelationId so a handler can record failed
// or unknown.

type OptionalReturnsValidator = GenericValidator | PropertyValidators | void;

export type AdminQueryCtx = QueryCtx & { readonly admin: AdminUser };
export type AdminMutationCtx = MutationCtx & { readonly admin: AdminUser };
export type AdminActionCtx = ActionCtx & {
  readonly admin: AdminUser;
  readonly auditCorrelationId: string;
};

export const adminQuery = <
  ArgsValidator extends PropertyValidators,
  ReturnsValidator extends OptionalReturnsValidator = void,
  ReturnValue extends ReturnValueForOptionalValidator<ReturnsValidator> =
    ReturnValueForOptionalValidator<ReturnsValidator>,
>(config: {
  args: ArgsValidator;
  returns?: ReturnsValidator;
  handler: (
    ctx: AdminQueryCtx,
    args: ObjectType<ArgsValidator>,
  ) => BoundaryResult<Awaited<ReturnValue>>;
}): RegisteredQuery<
  "public",
  ObjectType<ArgsValidator>,
  Promise<Awaited<ReturnValue>>
> => {
  const { args, returns, handler } = config;
  const definition = {
    args,
    ...(returns !== undefined ? { returns } : {}),
    handler: async (
      ctx: QueryCtx,
      parsedArgs: ObjectType<ArgsValidator>,
    ): Promise<Awaited<ReturnValue>> => {
      const admin = await requireAdmin(ctx);
      return await runTransactionBoundary(() =>
        handler({ ...ctx, admin }, parsedArgs),
      );
    },
  };
  return query(definition as never) as unknown as RegisteredQuery<
    "public",
    ObjectType<ArgsValidator>,
    Promise<Awaited<ReturnValue>>
  >;
};

export const adminMutation = <
  ArgsValidator extends PropertyValidators,
  ReturnsValidator extends OptionalReturnsValidator = void,
  ReturnValue extends ReturnValueForOptionalValidator<ReturnsValidator> =
    ReturnValueForOptionalValidator<ReturnsValidator>,
>(config: {
  args: ArgsValidator;
  returns?: ReturnsValidator;
  handler: (
    ctx: AdminMutationCtx,
    args: ObjectType<ArgsValidator>,
  ) => BoundaryResult<Awaited<ReturnValue>>;
}): RegisteredMutation<
  "public",
  ObjectType<ArgsValidator>,
  Promise<Awaited<ReturnValue>>
> => {
  const { args, returns, handler } = config;
  const definition = {
    args,
    ...(returns !== undefined ? { returns } : {}),
    handler: async (
      ctx: MutationCtx,
      parsedArgs: ObjectType<ArgsValidator>,
    ): Promise<Awaited<ReturnValue>> => {
      const admin = await requireAdmin(ctx);
      const result = await runTransactionBoundary(() =>
        handler({ ...ctx, admin }, parsedArgs),
      );
      const { name } = await ctx.meta.getFunctionMetadata();
      await insertAuditEvent(ctx, {
        actor: sessionActor(admin),
        verb: name,
        target: auditTarget(parsedArgs as Record<string, unknown>),
        outcome: "committed",
      });
      return result;
    },
  };
  return mutation(definition as never) as unknown as RegisteredMutation<
    "public",
    ObjectType<ArgsValidator>,
    Promise<Awaited<ReturnValue>>
  >;
};

export const adminAction = <
  ArgsValidator extends PropertyValidators,
  ReturnsValidator extends OptionalReturnsValidator = void,
  ReturnValue extends ReturnValueForOptionalValidator<ReturnsValidator> =
    ReturnValueForOptionalValidator<ReturnsValidator>,
>(config: {
  args: ArgsValidator;
  returns?: ReturnsValidator;
  handler: (
    ctx: AdminActionCtx,
    args: ObjectType<ArgsValidator>,
  ) => BoundaryResult<Awaited<ReturnValue>>;
}): RegisteredAction<
  "public",
  ObjectType<ArgsValidator>,
  Promise<Awaited<ReturnValue>>
> => {
  const { args, returns, handler } = config;
  const definition = {
    args,
    ...(returns !== undefined ? { returns } : {}),
    handler: async (
      ctx: ActionCtx,
      parsedArgs: ObjectType<ArgsValidator>,
    ): Promise<Awaited<ReturnValue>> => {
      const admin = await requireAdmin(ctx);
      const { name } = await ctx.meta.getFunctionMetadata();
      const auditCorrelationId = crypto.randomUUID();
      await ctx.runMutation(internal.audit.record, {
        actor: sessionActor(admin),
        verb: name,
        target: {},
        outcome: "attempted",
        correlationId: auditCorrelationId,
      });
      const result = await runActionBoundary(() =>
        handler({ ...ctx, admin, auditCorrelationId }, parsedArgs),
      );
      // A failed audit write leaves the event attempted; it never costs the
      // caller a result the provider already confirmed.
      await ctx
        .runMutation(internal.audit.recordOutcome, {
          correlationId: auditCorrelationId,
          outcome: "succeeded",
          target: auditTarget(parsedArgs as Record<string, unknown>),
        })
        .catch(() => undefined);
      return result;
    },
  };
  return action(definition as never) as unknown as RegisteredAction<
    "public",
    ObjectType<ArgsValidator>,
    Promise<Awaited<ReturnValue>>
  >;
};
