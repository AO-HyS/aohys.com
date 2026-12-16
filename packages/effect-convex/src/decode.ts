import { createDomainError, type DomainError } from '@aohys/domain'
import { Effect, Schema, type SchemaAST } from 'effect'

export const STRICT_PARSE_OPTIONS: SchemaAST.ParseOptions = {
  onExcessProperty: 'error',
  errors: 'all',
}

/**
 * Decodes an unknown input using an Effect v4 Schema in strict mode.
 * Maps any parse failure to `DomainError('VALIDATION_ERROR')` without leaking
 * internal parser internals to callers.
 */
export function decodeStrict<A, I>(
  schema: Schema.Codec<A, I>,
  input: unknown
): Effect.Effect<A, DomainError> {
  return Schema.decodeUnknownEffect(schema)(input, STRICT_PARSE_OPTIONS).pipe(
    Effect.mapError(() => createDomainError('VALIDATION_ERROR'))
  )
}

/**
 * Encodes a domain value into its Convex- or HTTP-serializable representation.
 */
export function encodeStrict<A, I>(
  schema: Schema.Codec<A, I>,
  value: A
): Effect.Effect<I, DomainError> {
  return Schema.encodeUnknownEffect(schema)(value, STRICT_PARSE_OPTIONS).pipe(
    Effect.mapError(() => createDomainError('INTERNAL_ERROR'))
  )
}

/**
 * Reads and strictly decodes a JSON request body in a Convex HTTP Action.
 */
export function decodeJsonBody<A, I>(
  schema: Schema.Codec<A, I>,
  request: Request
): Effect.Effect<A, DomainError> {
  return Effect.tryPromise({
    try: () => request.json() as Promise<unknown>,
    catch: () =>
      createDomainError('VALIDATION_ERROR', 'The JSON request body is invalid.'),
  }).pipe(Effect.flatMap((raw) => decodeStrict(schema, raw)))
}
