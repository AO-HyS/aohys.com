import {
  LEAD_INTENTS,
  LOCALES,
  PREFERRED_CONTACT_PATHS,
  isDomainError,
  type Environment,
} from "@aohys/domain";
import { getBoundaryErrorData } from "@aohys/effect-convex";
import { ConvexError } from "convex/values";
import { CONTACT_SUBMISSION_RATE_LIMIT_MESSAGE } from "./contact-abuse.js";
import {
  type ContactLeadInput,
  type LeadAnalyticsEvent,
} from "./contact-workflow.js";
import {
  normalizeContactReleaseSha,
  normalizeContactSourcePath,
} from "./contact-environment.js";

/*
 * HTTP payloads are untrusted at runtime even though the successful workflow
 * narrows them to ContactLeadInput. Keep the failure telemetry boundary honest
 * so rejected values cannot be reflected before validation.
 */
type ContactIntakeTelemetryInput = Partial<
  Record<keyof ContactLeadInput, unknown>
>;

export type PublicContactErrorCode =
  | "validation_error"
  | "rate_limited"
  | "provider_configuration_error"
  | "email_delivery_failed"
  | "analytics_delivery_failed"
  | "backend_unavailable";

export interface PublicContactError {
  status: 400 | 429 | 502 | 503;
  body: {
    ok: false;
    code: PublicContactErrorCode;
    error: string;
    message: string;
  };
}

export interface ContactIntakeFailureEventInput {
  environment: Environment;
  input?: ContactIntakeTelemetryInput;
  publicError: PublicContactError;
  error: unknown;
  releaseSha?: string;
}

type ContactIntakeRejectionReason =
  | "malformed_payload"
  | "invalid_fields"
  | "abuse_signal"
  | "rate_limited";

function canonicalValue(
  value: unknown,
  allowedValues: readonly string[],
): string | undefined {
  return typeof value === "string" && allowedValues.includes(value)
    ? value
    : undefined;
}

function errorTypeFor(error: unknown): string {
  const name = error instanceof Error ? error.name : "UnknownError";
  return [
    "AggregateError",
    "Error",
    "RangeError",
    "ReferenceError",
    "SyntaxError",
    "TypeError",
    "URIError",
  ].includes(name)
    ? name
    : "UnknownError";
}

function rejectionReasonFor(
  input: ContactIntakeTelemetryInput | undefined,
  publicError: PublicContactError,
  error: unknown,
): ContactIntakeRejectionReason | undefined {
  const message = error instanceof Error ? error.message : "";

  if (publicError.body.code === "rate_limited") return "rate_limited";
  if (message === "contact submission did not pass spam checks.")
    return "abuse_signal";
  if (!input && error instanceof SyntaxError) return "malformed_payload";
  if (publicError.body.code === "validation_error") return "invalid_fields";

  return undefined;
}

export function buildContactIntakeTelemetryEvent({
  environment,
  input,
  publicError,
  error,
  releaseSha,
}: ContactIntakeFailureEventInput): LeadAnalyticsEvent {
  const sourcePath = normalizeContactSourcePath(input?.sourcePath);
  const locale = canonicalValue(input?.locale, LOCALES);
  const intent = canonicalValue(input?.intent, LEAD_INTENTS);
  const preferredContactPath = canonicalValue(
    input?.preferredContactPath,
    PREFERRED_CONTACT_PATHS,
  );
  const rejectionReason = rejectionReasonFor(input, publicError, error);
  const release = normalizeContactReleaseSha(releaseSha);

  return {
    event: rejectionReason ? "lead_intake_rejected" : "lead_intake_failed",
    distinctId: rejectionReason
      ? `lead-rejection:${environment}`
      : `lead-intake:${environment}`,
    properties: {
      environment,
      code: publicError.body.code,
      status: publicError.status,
      error_type: errorTypeFor(error),
      reason: rejectionReason ?? "backend_failure",
      ...(sourcePath ? { source_path: sourcePath } : {}),
      ...(locale ? { locale } : {}),
      ...(intent ? { intent } : {}),
      ...(preferredContactPath
        ? { preferred_contact_path: preferredContactPath }
        : {}),
      has_company: Boolean(input?.company),
      has_phone: Boolean(input?.phone),
      ...(release ? { release } : {}),
    },
  };
}

function publicContactError(
  status: PublicContactError["status"],
  code: PublicContactErrorCode,
  message: string,
): PublicContactError {
  return {
    status,
    body: {
      ok: false,
      code,
      error: message,
      message,
    },
  };
}

export function buildPublicContactError(error: unknown): PublicContactError {
  if (isDomainError(error) || error instanceof ConvexError) {
    const data = getBoundaryErrorData(
      error instanceof ConvexError ? error.data : error,
    );
    if (data.code === "RATE_LIMITED") {
      return publicContactError(
        429,
        "rate_limited",
        "Please wait before sending another contact request.",
      );
    }
    if (data.code === "VALIDATION_ERROR") {
      return publicContactError(
        400,
        "validation_error",
        "Contact submission is invalid.",
      );
    }
    if (data.code === "PROVIDER_UNAVAILABLE") {
      return publicContactError(
        503,
        "provider_configuration_error",
        "Contact providers are not configured.",
      );
    }
  }

  const message = error instanceof Error ? error.message : "";

  if (message.includes(CONTACT_SUBMISSION_RATE_LIMIT_MESSAGE)) {
    return publicContactError(
      429,
      "rate_limited",
      "Please wait before sending another contact request.",
    );
  }

  if (message.startsWith("Contact providers are not configured")) {
    return publicContactError(
      503,
      "provider_configuration_error",
      "Contact providers are not configured.",
    );
  }

  if (message.startsWith("Resend notification failed")) {
    return publicContactError(
      502,
      "email_delivery_failed",
      "Contact notification could not be sent.",
    );
  }

  if (message.startsWith("PostHog capture failed")) {
    return publicContactError(
      502,
      "analytics_delivery_failed",
      "Contact analytics could not be recorded.",
    );
  }

  if (isValidationMessage(message)) {
    return publicContactError(
      400,
      "validation_error",
      "Contact submission is invalid.",
    );
  }

  return publicContactError(
    502,
    "backend_unavailable",
    "Contact backend is temporarily unavailable.",
  );
}

function isValidationMessage(message: string): boolean {
  return (
    message.endsWith(" is required.") ||
    message.endsWith(" must be valid.") ||
    message.includes(" is not supported.") ||
    message === "consentToContact must be true." ||
    message === "Invalid contact payload." ||
    message === "sourcePath must be an allowed contact path." ||
    message === "contact submission did not pass spam checks."
  );
}

export async function parseContactInput(
  request: Request,
): Promise<ContactLeadInput> {
  const payload: unknown = await request.json();

  if (!isContactInputShape(payload)) {
    throw new Error("Invalid contact payload.");
  }

  return payload;
}

function isContactInputShape(payload: unknown): payload is ContactLeadInput {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return false;
  }

  const values = payload as Record<string, unknown>;
  const requiredStringFields = [
    "name",
    "email",
    "preferredContactPath",
    "intent",
    "message",
    "sourcePath",
    "locale",
  ];
  const optionalStringFields = ["company", "phone", "referrer", "website"];

  return (
    requiredStringFields.every((field) => typeof values[field] === "string") &&
    optionalStringFields.every(
      (field) =>
        values[field] === undefined || typeof values[field] === "string",
    ) &&
    typeof values.consentToContact === "boolean" &&
    (values.formStartedAt === undefined ||
      (typeof values.formStartedAt === "number" &&
        Number.isFinite(values.formStartedAt)))
  );
}
