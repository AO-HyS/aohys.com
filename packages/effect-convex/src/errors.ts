import {
  DOMAIN_ERROR_HTTP_STATUS,
  DOMAIN_ERROR_MESSAGES,
  isDomainError,
  type DomainErrorCode,
} from '@aohys/domain'
import { ConvexError } from 'convex/values'

export interface BoundaryErrorData {
  readonly [key: string]: string
  readonly code: DomainErrorCode
  readonly message: string
}

export interface CodedBoundaryError {
  readonly code: DomainErrorCode
  readonly message?: string
  readonly publicMessage?: string
}

function isCodedBoundaryError(value: unknown): value is CodedBoundaryError {
  return (
    typeof value === 'object' &&
    value !== null &&
    'code' in value &&
    typeof (value as { readonly code?: unknown }).code === 'string' &&
    (value as { readonly code: string }).code in DOMAIN_ERROR_MESSAGES
  )
}

/**
 * Normalizes any error to a safe `{ code, message }` boundary payload without
 * leaking internal stack traces, provider secrets, or infrastructure internals.
 */
export function getBoundaryErrorData(error: unknown): BoundaryErrorData {
  if (isDomainError(error)) {
    return {
      code: error.code,
      message: error.publicMessage,
    }
  }

  if (isCodedBoundaryError(error)) {
    const customMessage =
      typeof error.publicMessage === 'string' &&
      error.publicMessage.trim().length > 0
        ? error.publicMessage.trim()
        : typeof error.message === 'string' && error.message.trim().length > 0
          ? error.message.trim()
          : DOMAIN_ERROR_MESSAGES[error.code]

    return {
      code: error.code,
      message: customMessage,
    }
  }

  return {
    code: 'INTERNAL_ERROR',
    message: DOMAIN_ERROR_MESSAGES.INTERNAL_ERROR,
  }
}

export function toBoundaryConvexError(
  error: unknown
): ConvexError<BoundaryErrorData> {
  if (error instanceof ConvexError) {
    const data = getBoundaryErrorData(error.data)
    return new ConvexError(data)
  }
  return new ConvexError(getBoundaryErrorData(error))
}

export function toHttpErrorResponse(
  error: unknown,
  headers?: HeadersInit
): Response {
  const data = getBoundaryErrorData(error)
  const status = DOMAIN_ERROR_HTTP_STATUS[data.code]
  const responseHeaders = new Headers(headers)
  responseHeaders.set('Content-Type', 'application/json; charset=utf-8')
  return new Response(JSON.stringify({ error: data }), {
    status,
    headers: responseHeaders,
  })
}
