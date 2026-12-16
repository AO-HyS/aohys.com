/**
 * Canonical Effect Schema v4 vocabularies for AOHYS.
 * Mirrors every vocabulary in packages/core/src/domain.ts so @aohys/core can
 * re-export cleanly without duplicating literal unions.
 */
import { Schema } from 'effect'

export const LOCALES = ['en', 'es'] as const // domain-vocabulary-ok
export const LocaleSchema = Schema.Literals(LOCALES)
export type Locale = typeof LocaleSchema.Type

export const ENVIRONMENTS = ['local', 'preview', 'production'] as const // domain-vocabulary-ok
export const EnvironmentSchema = Schema.Literals(ENVIRONMENTS)
export type Environment = typeof EnvironmentSchema.Type

// Environments where verification may write; production stays read-only.
export const VERIFICATION_ENVIRONMENTS = [
  'local',
  'preview',
] as const satisfies readonly Environment[] // domain-vocabulary-ok
export const VerificationEnvironmentSchema = Schema.Literals(
  VERIFICATION_ENVIRONMENTS
)
export type VerificationEnvironment = typeof VerificationEnvironmentSchema.Type

export const RELEASE_ENVIRONMENTS = ['preview', 'production'] as const // domain-vocabulary-ok
export const ReleaseEnvironmentSchema = Schema.Literals(RELEASE_ENVIRONMENTS)
export type ReleaseEnvironment = typeof ReleaseEnvironmentSchema.Type

export const LEAD_INTENTS = [
  'project',
  'hiring',
  'architecture-review',
  'website',
  'other',
] as const // domain-vocabulary-ok
export const LeadIntentSchema = Schema.Literals(LEAD_INTENTS)
export type LeadIntent = typeof LeadIntentSchema.Type

export const LEAD_STATUSES = ['new', 'reviewing', 'closed'] as const // domain-vocabulary-ok
export const LeadStatusSchema = Schema.Literals(LEAD_STATUSES)
export type LeadStatus = typeof LeadStatusSchema.Type

export const PREFERRED_CONTACT_PATHS = ['email', 'whatsapp'] as const // domain-vocabulary-ok
export const PreferredContactPathSchema = Schema.Literals(
  PREFERRED_CONTACT_PATHS
)
export type PreferredContactPath = typeof PreferredContactPathSchema.Type

export const PUBLICATION_SCOPES = ['project', 'resume', 'all'] as const // domain-vocabulary-ok
export const PublicationScopeSchema = Schema.Literals(PUBLICATION_SCOPES)
export type PublicationScope = typeof PublicationScopeSchema.Type

export const PUBLICATION_REQUEST_STATES = [
  'published-locally',
  'release-requested',
  'release-acknowledged',
  'release-failed',
  'deployed',
  'rollback-needed',
] as const // domain-vocabulary-ok
export const PublicationRequestStateSchema = Schema.Literals(
  PUBLICATION_REQUEST_STATES
)
export type PublicationRequestState = typeof PublicationRequestStateSchema.Type

export const PUBLICATION_ATTEMPT_STATES = [
  'scheduled',
  'dispatching',
  'acknowledged',
  'failed',
  'ambiguous',
] as const // domain-vocabulary-ok
export const PublicationAttemptStateSchema = Schema.Literals(
  PUBLICATION_ATTEMPT_STATES
)
export type PublicationAttemptState = typeof PublicationAttemptStateSchema.Type

export const PUBLICATION_WORKFLOW_OUTCOMES = ['failure', 'cancelled'] as const // domain-vocabulary-ok
export const PublicationWorkflowOutcomeSchema = Schema.Literals(
  PUBLICATION_WORKFLOW_OUTCOMES
)
export type PublicationWorkflowOutcome =
  typeof PublicationWorkflowOutcomeSchema.Type

// Results of an explicit provider status check; never inferred from time.
export const PUBLICATION_PROVIDER_STATUSES = ['not-found', 'unknown'] as const // domain-vocabulary-ok
export const PublicationProviderStatusSchema = Schema.Literals(
  PUBLICATION_PROVIDER_STATUSES
)
export type PublicationProviderStatus =
  typeof PublicationProviderStatusSchema.Type

// Only a confirmed missing dispatch may be rescheduled.
export const RETRYABLE_PUBLICATION_PROVIDER_STATUSES = [
  'not-found',
] as const satisfies readonly PublicationProviderStatus[] // domain-vocabulary-ok
export const RetryablePublicationProviderStatusSchema = Schema.Literals(
  RETRYABLE_PUBLICATION_PROVIDER_STATUSES
)
export type RetryablePublicationProviderStatus =
  typeof RetryablePublicationProviderStatusSchema.Type

export const MEDIA_STORAGE_PROVIDERS = [
  'cloudflare-images',
  'cloudflare-r2',
  'external',
] as const // domain-vocabulary-ok
export const MediaStorageProviderSchema = Schema.Literals(
  MEDIA_STORAGE_PROVIDERS
)
export type MediaStorageProvider = typeof MediaStorageProviderSchema.Type

// Direct uploads never target R2.
export const WRITABLE_MEDIA_STORAGE_PROVIDERS = [
  'cloudflare-images',
  'external',
] as const satisfies readonly MediaStorageProvider[] // domain-vocabulary-ok
export const WritableMediaStorageProviderSchema = Schema.Literals(
  WRITABLE_MEDIA_STORAGE_PROVIDERS
)
export type WritableMediaStorageProvider =
  typeof WritableMediaStorageProviderSchema.Type

export const MEDIA_USAGES = [
  'case-study',
  'resume',
  'architecture',
  'site',
] as const // domain-vocabulary-ok
export const MediaUsageSchema = Schema.Literals(MEDIA_USAGES)
export type MediaUsage = typeof MediaUsageSchema.Type

export const MEDIA_STATUSES = ['draft', 'published', 'archived'] as const // domain-vocabulary-ok
export const MediaStatusSchema = Schema.Literals(MEDIA_STATUSES)
export type MediaStatus = typeof MediaStatusSchema.Type

export const SITE_SETTING_KEYS = ['PUBLIC_WHATSAPP_URL'] as const // domain-vocabulary-ok
export const SiteSettingKeySchema = Schema.Literals(SITE_SETTING_KEYS)
export type SiteSettingKey = typeof SiteSettingKeySchema.Type

export const VARIABLE_CLASSIFICATIONS = [
  'public-build-value',
  'server-secret',
  'provider-output',
  'policy-value',
] as const // domain-vocabulary-ok
export const VariableClassificationSchema = Schema.Literals(
  VARIABLE_CLASSIFICATIONS
)
export type VariableClassification = typeof VariableClassificationSchema.Type

// Where an Environment Contract variable is delivered.
export const VARIABLE_DESTINATIONS = [
  'convex-runtime',
  'pages-runtime',
  'release-job',
] as const // domain-vocabulary-ok
export const VariableDestinationSchema = Schema.Literals(VARIABLE_DESTINATIONS)
export type VariableDestination = typeof VariableDestinationSchema.Type

// How the release workflow supplies a variable to a release job.
export const GITHUB_VALUE_SOURCES = [
  'environment-name',
  'release-sha',
  'variable',
  'secret',
] as const // domain-vocabulary-ok
export const GithubValueSourceSchema = Schema.Literals(GITHUB_VALUE_SOURCES)
export type GithubValueSource = typeof GithubValueSourceSchema.Type

// Site settings are never secrets.
export const SITE_SETTING_CLASSIFICATIONS = [
  'public-build-value',
  'provider-output',
  'policy-value',
] as const // domain-vocabulary-ok
export const SiteSettingClassificationSchema = Schema.Literals(
  SITE_SETTING_CLASSIFICATIONS
)
export type SiteSettingClassification =
  typeof SiteSettingClassificationSchema.Type

export const CASE_STUDY_STATUSES = [
  'production-proof',
  'active-build',
  'private-build',
  'enterprise-confidential',
  'engineering-practice',
] as const // domain-vocabulary-ok
export const CaseStudyStatusSchema = Schema.Literals(CASE_STUDY_STATUSES)
export type CaseStudyStatus = typeof CaseStudyStatusSchema.Type

// Who wrote an audit event: the dashboard session resolved by requireAdmin,
// an operator CLI without a session, or the scheduler. A client-supplied name
// is never an actor.
export const AUDIT_ACTOR_KINDS = ['session', 'operator', 'system'] as const // domain-vocabulary-ok
export const AuditActorKindSchema = Schema.Literals(AUDIT_ACTOR_KINDS)
export type AuditActorKind = typeof AuditActorKindSchema.Type

// committed: a mutation's write. attempted, then succeeded, failed (confirmed
// by the provider) or unknown (response lost): an external effect.
export const AUDIT_OUTCOMES = [
  'committed',
  'attempted',
  'succeeded',
  'failed',
  'unknown',
] as const // domain-vocabulary-ok
export const AuditOutcomeSchema = Schema.Literals(AUDIT_OUTCOMES)
export type AuditOutcome = typeof AuditOutcomeSchema.Type

// The class of credential an operator used, never its value.
export const OPERATOR_CREDENTIALS = ['deploy-key', 'cli-session'] as const // domain-vocabulary-ok
export const OperatorCredentialSchema = Schema.Literals(OPERATOR_CREDENTIALS)
export type OperatorCredential = typeof OperatorCredentialSchema.Type

export const CASE_STUDY_EVIDENCE_STATUSES = [
  'missing',
  'sanitized',
  'published',
] as const // domain-vocabulary-ok
export const CaseStudyEvidenceStatusSchema = Schema.Literals(
  CASE_STUDY_EVIDENCE_STATUSES
)
export type CaseStudyEvidenceStatus = typeof CaseStudyEvidenceStatusSchema.Type
