import {
  AuditActorKindSchema,
  AuditOutcomeSchema,
  CaseStudyEvidenceStatusSchema,
  CaseStudyStatusSchema,
  EnvironmentSchema,
  LeadIntentSchema,
  LeadStatusSchema,
  LocaleSchema,
  MediaStatusSchema,
  MediaStorageProviderSchema,
  MediaUsageSchema,
  OperatorCredentialSchema,
  PreferredContactPathSchema,
  PublicationAttemptStateSchema,
  PublicationProviderStatusSchema,
  PublicationRequestStateSchema,
  PublicationScopeSchema,
  PublicationWorkflowOutcomeSchema,
  ReleaseEnvironmentSchema,
  RetryablePublicationProviderStatusSchema,
  SiteSettingClassificationSchema,
  SiteSettingKeySchema,
  WritableMediaStorageProviderSchema,
} from "@aohys/domain";
import { convexValidator } from "@aohys/effect-convex";
import { v, type VLiteral, type VUnion } from "convex/values";

// Helper retained for callers that derive literal unions from const arrays.
export function literals<const T extends readonly [string, ...string[]]>(
  values: T,
) {
  return v.union(...values.map((value) => v.literal(value))) as VUnion<
    T[number],
    { -readonly [K in keyof T]: VLiteral<T[K]> },
    "required"
  >;
}

// Convex validators derived directly from canonical @aohys/domain Effect v4 schemas.
export const localeValidator = convexValidator(LocaleSchema, "Locale");
export const environmentValidator = convexValidator(
  EnvironmentSchema,
  "Environment",
);
export const releaseEnvironmentValidator = convexValidator(
  ReleaseEnvironmentSchema,
  "ReleaseEnvironment",
);
export const leadIntentValidator = convexValidator(
  LeadIntentSchema,
  "LeadIntent",
);
export const leadStatusValidator = convexValidator(
  LeadStatusSchema,
  "LeadStatus",
);
export const preferredContactPathValidator = convexValidator(
  PreferredContactPathSchema,
  "PreferredContactPath",
);
export const publicationScopeValidator = convexValidator(
  PublicationScopeSchema,
  "PublicationScope",
);
export const publicationRequestStateValidator = convexValidator(
  PublicationRequestStateSchema,
  "PublicationRequestState",
);
export const publicationAttemptStateValidator = convexValidator(
  PublicationAttemptStateSchema,
  "PublicationAttemptState",
);
export const publicationWorkflowOutcomeValidator = convexValidator(
  PublicationWorkflowOutcomeSchema,
  "PublicationWorkflowOutcome",
);
export const publicationProviderStatusValidator = convexValidator(
  PublicationProviderStatusSchema,
  "PublicationProviderStatus",
);
export const retryablePublicationProviderStatusValidator = convexValidator(
  RetryablePublicationProviderStatusSchema,
  "RetryablePublicationProviderStatus",
);
export const mediaStorageProviderValidator = convexValidator(
  MediaStorageProviderSchema,
  "MediaStorageProvider",
);
export const writableMediaStorageProviderValidator = convexValidator(
  WritableMediaStorageProviderSchema,
  "WritableMediaStorageProvider",
);
export const mediaUsageValidator = convexValidator(
  MediaUsageSchema,
  "MediaUsage",
);
export const auditActorKindValidator = convexValidator(
  AuditActorKindSchema,
  "AuditActorKind",
);
export const auditOutcomeValidator = convexValidator(
  AuditOutcomeSchema,
  "AuditOutcome",
);
export const operatorCredentialValidator = convexValidator(
  OperatorCredentialSchema,
  "OperatorCredential",
);
export const mediaStatusValidator = convexValidator(
  MediaStatusSchema,
  "MediaStatus",
);
export const siteSettingKeyValidator = convexValidator(
  SiteSettingKeySchema,
  "SiteSettingKey",
);
export const siteSettingClassificationValidator = convexValidator(
  SiteSettingClassificationSchema,
  "SiteSettingClassification",
);
export const caseStudyStatusValidator = convexValidator(
  CaseStudyStatusSchema,
  "CaseStudyStatus",
);
export const caseStudyEvidenceStatusValidator = convexValidator(
  CaseStudyEvidenceStatusSchema,
  "CaseStudyEvidenceStatus",
);
