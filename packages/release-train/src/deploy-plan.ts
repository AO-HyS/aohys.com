import { type ReleaseEnvironment } from "@aohys/core/domain";
import {
  CANONICAL_ORIGIN,
  CLOUDFLARE_PROJECT_NAME,
  RELEASE_TARGETS,
} from "@aohys/core/release-targets";

export { CLOUDFLARE_PROJECT_NAME };

export interface CloudflareWorkersDeployPlan {
  environment: ReleaseEnvironment;
  githubEnvironment: ReleaseEnvironment;
  stage: "preview" | "prod";
  branch: "develop" | "main";
  projectName: typeof CLOUDFLARE_PROJECT_NAME;
  siteWorkerName: string;
  dashboardWorkerName: string;
  directory: "apps/site/dist";
  command: readonly string[];
  siteUrl: string;
  liveUrl: string;
  canonicalUrl: string;
}

// Backwards-compatible alias for callers migrating from Pages terminology.
export type CloudflarePagesDeployPlan = CloudflareWorkersDeployPlan;

const SITE_DIST_DIRECTORY = "apps/site/dist" as const;

export function buildCloudflareWorkersDeployPlan(
  environment: ReleaseEnvironment,
): CloudflareWorkersDeployPlan {
  const target = RELEASE_TARGETS[environment];
  const stage = environment === "production" ? "prod" : "preview";

  return {
    environment,
    githubEnvironment: environment,
    stage,
    branch: target.branch,
    projectName: CLOUDFLARE_PROJECT_NAME,
    siteWorkerName: `aohys-site-${stage}`,
    dashboardWorkerName: `aohys-dashboard-${stage}`,
    directory: SITE_DIST_DIRECTORY,
    command: ["tsx", "scripts/deploy-cloudflare-workers.ts", environment],
    siteUrl: target.siteUrl,
    liveUrl: target.liveUrl,
    canonicalUrl: CANONICAL_ORIGIN,
  };
}

export const buildCloudflarePagesDeployPlan = buildCloudflareWorkersDeployPlan;
