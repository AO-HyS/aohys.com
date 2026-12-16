import { Schema } from 'effect'

export const DOMAIN_ERROR_CODES = [
  'VALIDATION_ERROR',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'PRECONDITION_FAILED',
  'RATE_LIMITED',
  'PROVIDER_UNAVAILABLE',
  'INTERNAL_ERROR',
] as const

export const DomainErrorCodeSchema = Schema.Literals(DOMAIN_ERROR_CODES)

export type DomainErrorCode = typeof DomainErrorCodeSchema.Type

export const DOMAIN_ERROR_MESSAGES: Readonly<Record<DomainErrorCode, string>> =
  {
    VALIDATION_ERROR: 'Review the submitted input and try again.',
    UNAUTHORIZED: 'Authentication is required to continue.',
    FORBIDDEN: 'This account is not allowed to perform this action.',
    NOT_FOUND: 'The requested resource could not be found.',
    CONFLICT: 'The operation conflicts with the current state.',
    PRECONDITION_FAILED: 'Preconditions for this operation were not met.',
    RATE_LIMITED: 'Too many requests in a short period. Try again shortly.',
    PROVIDER_UNAVAILABLE:
      'An external provider is currently unavailable. Try again shortly.',
    INTERNAL_ERROR: 'An unexpected error occurred. Try again later.',
  }

export const DOMAIN_ERROR_HTTP_STATUS: Readonly<
  Record<DomainErrorCode, number>
> = {
  VALIDATION_ERROR: 422,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  PRECONDITION_FAILED: 412,
  RATE_LIMITED: 429,
  PROVIDER_UNAVAILABLE: 503,
  INTERNAL_ERROR: 500,
}

export function getDomainErrorMessage(
  code: DomainErrorCode,
  override?: string
): string {
  const trimmed = override?.trim()
  return trimmed && trimmed.length > 0 ? trimmed : DOMAIN_ERROR_MESSAGES[code]
}

export function getDomainErrorHttpStatus(code: DomainErrorCode): number {
  return DOMAIN_ERROR_HTTP_STATUS[code]
}

export class DomainError extends Schema.TaggedError<DomainError>()(
  'DomainError',
  {
    code: DomainErrorCodeSchema,
    detail: Schema.optionalKey(Schema.String),
  }
) {
  get publicMessage(): string {
    return getDomainErrorMessage(this.code, this.detail)
  }

  get httpStatus(): number {
    return DOMAIN_ERROR_HTTP_STATUS[this.code]
  }
}

export function createDomainError(
  code: DomainErrorCode,
  detail?: string
): DomainError {
  return detail !== undefined
    ? new DomainError({ code, detail })
    : new DomainError({ code })
}

export function validationError(detail?: string): DomainError {
  return createDomainError('VALIDATION_ERROR', detail)
}

export function unauthorizedError(detail?: string): DomainError {
  return createDomainError('UNAUTHORIZED', detail)
}

export function forbiddenError(detail?: string): DomainError {
  return createDomainError('FORBIDDEN', detail)
}

export function notFoundError(detail?: string): DomainError {
  return createDomainError('NOT_FOUND', detail)
}

export function conflictError(detail?: string): DomainError {
  return createDomainError('CONFLICT', detail)
}

export function preconditionFailedError(detail?: string): DomainError {
  return createDomainError('PRECONDITION_FAILED', detail)
}

export function rateLimitedError(detail?: string): DomainError {
  return createDomainError('RATE_LIMITED', detail)
}

export function providerUnavailableError(detail?: string): DomainError {
  return createDomainError('PROVIDER_UNAVAILABLE', detail)
}

export function internalError(detail?: string): DomainError {
  return createDomainError('INTERNAL_ERROR', detail)
}

export function isDomainError(value: unknown): value is DomainError {
  if (value instanceof DomainError) return true
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return (
    record['_tag'] === 'DomainError' &&
    typeof record['code'] === 'string' &&
    record['code'] in DOMAIN_ERROR_MESSAGES
  )
}
