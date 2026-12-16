import type { ComponentType } from "react";
import { lazyRouteComponent } from "@tanstack/react-router";
import {
  BriefcaseIcon,
  FileTextIcon,
  GearIcon,
  SquaresFourIcon,
  TrayIcon,
} from "@aohys/ui/icons";
import type { DashboardNavigationId } from "@/navigation";

interface DashboardNavigationLoader {
  icon: ComponentType;
  component: ComponentType;
}

export const dashboardNavigationLoaders = {
  overview: {
    icon: SquaresFourIcon,
    component: lazyRouteComponent(
      () => import("@/features/overview"),
      "DashboardHome",
    ),
  },
  projects: {
    icon: BriefcaseIcon,
    component: lazyRouteComponent(
      () => import("@/features/projects"),
      "ProjectsScreen",
    ),
  },
  leads: {
    icon: TrayIcon,
    component: lazyRouteComponent(
      () => import("@/features/leads"),
      "LeadsScreen",
    ),
  },
  resume: {
    icon: FileTextIcon,
    component: lazyRouteComponent(
      () => import("@/features/resume"),
      "ResumeScreen",
    ),
  },
  settings: {
    icon: GearIcon,
    component: lazyRouteComponent(
      () => import("@/features/settings"),
      "SettingsScreen",
    ),
  },
} satisfies Record<DashboardNavigationId, DashboardNavigationLoader>;
