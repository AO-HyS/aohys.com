// Stage rules for AOHYS's Alchemy v2 stack. Pure (no Alchemy, no I/O) so the
// guard runs before any resource is declared and tooling can import it directly.
//
// Accepted stages: `dev`, `preview`, and `prod`.
// Resource names and runtime environment derive strictly from the stage:
//   - Site Worker:      aohys-site-<stage>
//   - Dashboard Worker: aohys-dashboard-<stage>
//   - AOHYS_ENV:        dev -> local, preview -> preview, prod -> production

import type { Environment } from "@aohys/domain";

export const ACCEPTED_STAGES = ["dev", "preview", "prod"] as const;
export type AohysStage = (typeof ACCEPTED_STAGES)[number];
export type AohysEnvironment = Environment;

/** A `workers.dev` label allows at most 63 lowercase alphanumeric/hyphen chars. */
export const MAX_RESOURCE_NAME_LENGTH = 63;

const VALID_NAME = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const ACCEPTED_STAGE_SET: ReadonlySet<string> = new Set(ACCEPTED_STAGES);

const STAGE_TO_ENVIRONMENT: Readonly<Record<AohysStage, AohysEnvironment>> = {
  dev: "local",
  preview: "preview",
  prod: "production",
};

export class StageRefusedError extends Error {
  override readonly name = "StageRefusedError";
  readonly stage: string;

  constructor(stage: string, reason: string) {
    super(`Stage "${stage}" refused: ${reason}`);
    this.stage = stage;
  }
}

export interface StageTemplate {
  readonly stage: AohysStage;
  readonly environment: AohysEnvironment;
  readonly site: { readonly workerName: string };
  readonly dashboard: { readonly workerName: string };
}

export function stageEnvironment(stage: AohysStage): AohysEnvironment {
  return STAGE_TO_ENVIRONMENT[stage];
}

export function siteWorkerName(stage: AohysStage): string {
  return `aohys-site-${stage}`;
}

export function dashboardWorkerName(stage: AohysStage): string {
  return `aohys-dashboard-${stage}`;
}

function assertValidResourceName(
  stage: string,
  label: string,
  name: string,
): void {
  if (!VALID_NAME.test(name) || name.length > MAX_RESOURCE_NAME_LENGTH) {
    throw new StageRefusedError(
      stage,
      `${label} "${name}" must match [a-z0-9-] and be at most ${MAX_RESOURCE_NAME_LENGTH} characters`,
    );
  }
}

/**
 * Resolves a stage name to its AOHYS Cloudflare resource template, or throws
 * StageRefusedError. Every provider and state store operation validates the
 * stage through this function before touching Cloudflare.
 */
export function stageTemplate(stage: string): StageTemplate {
  if (typeof stage !== "string" || stage.trim().length === 0) {
    throw new StageRefusedError(String(stage), "the stage name is empty");
  }
  if (!ACCEPTED_STAGE_SET.has(stage)) {
    throw new StageRefusedError(
      stage,
      `accepted stages are ${ACCEPTED_STAGES.map((item) => `"${item}"`).join(", ")}`,
    );
  }

  const accepted = stage as AohysStage;
  const environment = stageEnvironment(accepted);
  const site = siteWorkerName(accepted);
  const dashboard = dashboardWorkerName(accepted);

  assertValidResourceName(accepted, "Site Worker", site);
  assertValidResourceName(accepted, "Dashboard SPA Worker", dashboard);

  return {
    stage: accepted,
    environment,
    site: { workerName: site },
    dashboard: { workerName: dashboard },
  };
}
