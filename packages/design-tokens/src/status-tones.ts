// Semantic status tone maps for AOHYS dashboard badges.
// Every operational status badge resolves to one of these five tones backed by
// the dashboard OKLCH tokens in theme.css.

export type StatusTone =
  | "neutral"
  | "success"
  | "attention"
  | "pending"
  | "danger";

export const STATUS_TONE_CLASSES: Record<StatusTone, string> = {
  neutral: "",
  success: "border-success/40 bg-success/10 text-success-foreground",
  attention: "border-attention/40 bg-attention/15 text-attention-foreground",
  pending: "border-primary/60 bg-primary/20 text-foreground",
  danger: "border-destructive/40 bg-destructive/10 text-destructive",
};

export type LeadStatusKey = "new" | "reviewing" | "closed";

export const LEAD_STATUS_TONES: Record<LeadStatusKey, StatusTone> = {
  new: "attention",
  reviewing: "neutral",
  closed: "success",
};

export type MediaStatusKey = "draft" | "published" | "archived";

export const MEDIA_STATUS_TONES: Record<
  MediaStatusKey,
  { label: string; tone: StatusTone }
> = {
  draft: { label: "Draft", tone: "neutral" },
  published: { label: "Published", tone: "success" },
  archived: { label: "Archived", tone: "neutral" },
};

export type PublicationStateKey =
  | "published-locally"
  | "release-requested"
  | "release-acknowledged"
  | "release-failed"
  | "deployed"
  | "rollback-needed";

export const PUBLICATION_STATE_TONES: Record<PublicationStateKey, StatusTone> =
  {
    "published-locally": "neutral",
    "release-requested": "attention",
    "release-acknowledged": "attention",
    "release-failed": "danger",
    deployed: "success",
    "rollback-needed": "danger",
  };

export type CaseStudyStatusKey = "draft" | "published" | "archived";

export const CASE_STUDY_STATUS_TONES: Record<CaseStudyStatusKey, StatusTone> = {
  draft: "neutral",
  published: "success",
  archived: "neutral",
};

export type SaveBarStateKey = "clean" | "dirty" | "saving" | "saved" | "error";

export const SAVE_BAR_STATE_TONES: Record<
  SaveBarStateKey,
  { label: string; tone: StatusTone }
> = {
  clean: { label: "Up to date", tone: "neutral" },
  dirty: { label: "Unsaved changes", tone: "attention" },
  saving: { label: "Saving", tone: "pending" },
  saved: { label: "Saved", tone: "success" },
  error: { label: "Save failed", tone: "danger" },
};
