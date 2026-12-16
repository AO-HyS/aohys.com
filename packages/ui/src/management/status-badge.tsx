import type { ComponentType } from "react";
import {
  STATUS_TONE_CLASSES,
  type StatusTone,
} from "@aohys/design-tokens/status-tones";
import {
  CheckCircleIcon,
  CircleIcon,
  ClockIcon,
  WarningIcon,
  XCircleIcon,
} from "@phosphor-icons/react";

import { Badge } from "../components/badge";
import { cn } from "../lib/utils";

export type { StatusTone };

type StatusIconComponent = ComponentType<{
  "data-icon"?: string;
  "aria-hidden"?: boolean | "true" | "false";
}>;

const iconByTone = {
  neutral: CircleIcon,
  success: CheckCircleIcon,
  attention: WarningIcon,
  pending: ClockIcon,
  danger: XCircleIcon,
} as const satisfies Record<StatusTone, StatusIconComponent>;

export interface StatusBadgeProps {
  tone: StatusTone;
  children: string;
  icon?: StatusIconComponent;
}

export function StatusBadge({
  tone,
  children,
  icon: IconOverride,
}: StatusBadgeProps) {
  const Icon = IconOverride ?? iconByTone[tone];

  return (
    <Badge
      data-slot="status-badge"
      data-tone={tone}
      variant="outline"
      className={cn("rounded-md", STATUS_TONE_CLASSES[tone])}
    >
      <Icon data-icon="inline-start" aria-hidden="true" />
      <span>{children}</span>
    </Badge>
  );
}
