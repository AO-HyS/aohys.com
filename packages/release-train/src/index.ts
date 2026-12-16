import {
  validateEnvironmentContract,
  type EnvironmentValidationResult,
} from "@aohys/environment";
import { type ReleaseEnvironment } from "@aohys/core/domain";

export {
  ensureCloudflarePagesDomain,
  parseCloudflareProductionDomainEnvironment,
  type CloudflareProductionDomainConfig,
  type CloudflarePagesDomain,
  type CloudflarePagesDomainStatus,
  type EnsureCloudflarePagesDomainOptions,
  type EnsureCloudflarePagesDomainResult,
} from "./cloudflare-pages-domain.js";

export {
  buildReleasePlan,
  formatReleaseStep,
  type ReleaseStep,
} from "./release-plan.js";

import {
  buildCloudflareWorkersDeployPlan,
  CLOUDFLARE_PROJECT_NAME,
} from "./deploy-plan.js";

export {
  buildCloudflarePagesDeployPlan,
  buildCloudflareWorkersDeployPlan,
  type CloudflarePagesDeployPlan,
  type CloudflareWorkersDeployPlan,
} from "./deploy-plan.js";

function escapeRegexLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function extractCloudflarePagesDeploymentUrl(
  output: string,
  projectName: string = CLOUDFLARE_PROJECT_NAME,
): string | undefined {
  const customPreviewUrlPattern = /https:\/\/preview\.aohys\.com\b/g;
  const customPreviewUrls = output.match(customPreviewUrlPattern);
  if (customPreviewUrls?.length) {
    return customPreviewUrls.at(-1);
  }

  const workerUrlPattern =
    /https:\/\/aohys-site-(?:preview|prod|dev)\.[a-z0-9-]+\.workers\.dev/g;
  const workerUrls = output.match(workerUrlPattern);
  if (workerUrls?.length) {
    return workerUrls.at(-1);
  }

  const pagesUrlPattern = new RegExp(
    `https://[a-z0-9-]+\\.${escapeRegexLiteral(projectName)}\\.pages\\.dev`,
    "g",
  );
  const pagesUrls = output.match(pagesUrlPattern);

  return pagesUrls?.at(-1);
}

export const extractCloudflareDeploymentUrl =
  extractCloudflarePagesDeploymentUrl;

export function validateReleaseEnvironment(
  environment: ReleaseEnvironment,
  values: Record<string, string | undefined>,
): EnvironmentValidationResult {
  const plan = buildCloudflareWorkersDeployPlan(environment);
  const contract = validateEnvironmentContract(environment, values, {
    target: "release",
  });
  const errors = [...contract.errors];

  if (values.AOHYS_ENV && values.AOHYS_ENV !== environment) {
    errors.push(`AOHYS_ENV must be ${environment} for ${environment} release.`);
  }

  if (values.PUBLIC_SITE_URL && values.PUBLIC_SITE_URL !== plan.siteUrl) {
    errors.push(
      `PUBLIC_SITE_URL must be ${plan.siteUrl} for ${environment} release.`,
    );
  }

  if (
    values.CLOUDFLARE_PROJECT_NAME &&
    values.CLOUDFLARE_PROJECT_NAME !== plan.projectName
  ) {
    errors.push(`CLOUDFLARE_PROJECT_NAME must be ${plan.projectName}.`);
  }

  return {
    ok: errors.length === 0,
    errors,
  };
}
