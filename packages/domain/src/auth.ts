import { Effect } from "effect";

import {
  forbiddenError,
  unauthorizedError,
  type DomainError,
} from "./errors.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface AdminIdentity {
  readonly id: string;
  readonly email: string;
  readonly name?: string;
}

export interface AdminSessionCandidate {
  readonly id?: string | null;
  readonly email?: string | null;
  readonly name?: string | null;
}

export type AdminAllowlistInput = string | readonly string[] | undefined;

export function normalizeAdminEmail(
  email: string | null | undefined,
): string | null {
  if (typeof email !== "string") return null;
  const normalized = email.trim().toLowerCase();
  return EMAIL_PATTERN.test(normalized) ? normalized : null;
}

/**
 * Parses `ADMIN_EMAIL` (comma-separated string or string array) into a
 * normalized, deduplicated lowercase list. Invalid or blank entries are
 * discarded so fail-closed checks never match malformed values.
 */
export function parseAdminAllowlist(
  allowlist: AdminAllowlistInput,
): readonly string[] {
  if (allowlist === undefined) return [];
  const rawEntries =
    typeof allowlist === "string" ? allowlist.split(",") : allowlist;
  const normalized = new Set<string>();
  for (const entry of rawEntries) {
    const email = normalizeAdminEmail(entry);
    if (email !== null) {
      normalized.add(email);
    }
  }
  return Array.from(normalized);
}

/**
 * Pure fail-closed allowlist check. Returns `false` whenever the allowlist is
 * empty, the candidate email is missing/malformed, or the email is not matched.
 */
export function isAllowedAdminEmail(
  email: string | null | undefined,
  allowlist: AdminAllowlistInput,
): boolean {
  const normalizedEmail = normalizeAdminEmail(email);
  if (normalizedEmail === null) return false;

  const allowed = parseAdminAllowlist(allowlist);
  if (allowed.length === 0) return false;

  return allowed.includes(normalizedEmail);
}

/**
 * Enforces an authenticated admin session against the configured allowlist.
 * Fails closed with `UNAUTHORIZED` when unauthenticated/missing email, or
 * `FORBIDDEN` when the allowlist is empty or does not match.
 */
export function assertAdminSession(
  session: AdminSessionCandidate | null | undefined,
  allowlist: AdminAllowlistInput,
): Effect.Effect<AdminIdentity, DomainError> {
  if (
    !session ||
    typeof session.id !== "string" ||
    session.id.trim().length === 0
  ) {
    return Effect.fail(
      unauthorizedError("Authentication is required for dashboard access."),
    );
  }

  const normalizedEmail = normalizeAdminEmail(session.email);
  if (normalizedEmail === null) {
    return Effect.fail(
      unauthorizedError(
        "Authenticated session is missing a valid email address.",
      ),
    );
  }

  if (!isAllowedAdminEmail(normalizedEmail, allowlist)) {
    return Effect.fail(
      forbiddenError("This account is not allowed to use the dashboard."),
    );
  }

  const trimmedName =
    typeof session.name === "string" && session.name.trim().length > 0
      ? session.name.trim()
      : undefined;

  return Effect.succeed({
    id: session.id.trim(),
    email: normalizedEmail,
    ...(trimmedName !== undefined ? { name: trimmedName } : {}),
  });
}
