import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";
import {
  RELEASE_ENVIRONMENTS,
  type ReleaseEnvironment,
} from "@aohys/core/domain";

function parseReleaseEnvironment(
  input: string | undefined,
): ReleaseEnvironment {
  if (input && (RELEASE_ENVIRONMENTS as readonly string[]).includes(input)) {
    return input as ReleaseEnvironment;
  }
  throw new Error(
    `Usage: tsx scripts/deploy-cloudflare-workers.ts <${RELEASE_ENVIRONMENTS.join("|")}>`,
  );
}

export function resolveAlchemyStage(
  environment: ReleaseEnvironment,
): "preview" | "prod" {
  return environment === "production" ? "prod" : "preview";
}

function runCommand(
  command: string,
  args: readonly string[],
  env: NodeJS.ProcessEnv,
): void {
  const result = spawnSync(command, args, {
    stdio: "inherit",
    env,
  });

  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(" ")} failed with exit code ${result.status ?? "unknown"}.`,
    );
  }
}

export function deployCloudflareWorkers(
  environment: ReleaseEnvironment,
  baseEnv: NodeJS.ProcessEnv = process.env,
): void {
  const stage = resolveAlchemyStage(environment);
  const env: NodeJS.ProcessEnv = {
    ...baseEnv,
    AOHYS_ENV: environment,
  };

  // Never allow local-dev auth or non-production PostHog into cloud deploys.
  delete env.AOHYS_LOCAL_DEV_AUTH;
  delete env.AOHYS_LOCAL_AUTH_URL;
  if (environment !== "production") {
    delete env.PUBLIC_POSTHOG_KEY;
  }

  // Always run Alchemy with a state directory strictly outside the repository.
  let ephemeralStateDir: string | undefined;
  if (!env.ALCHEMY_STATE_DIR?.trim()) {
    ephemeralStateDir = mkdtempSync(
      path.join(tmpdir(), `aohys-alchemy-${stage}-`),
    );
    env.ALCHEMY_STATE_DIR = ephemeralStateDir;
  }

  try {
    console.log(
      `[workers] Deploying AOHYS Cloudflare Workers stack (stage=${stage}, env=${environment}) via Alchemy v2...`,
    );
    runCommand(
      "pnpm",
      [
        "exec",
        "alchemy",
        "deploy",
        "infra/alchemy.run.ts",
        "--stage",
        stage,
        "--yes",
      ],
      env,
    );
  } finally {
    if (ephemeralStateDir) {
      rmSync(ephemeralStateDir, { recursive: true, force: true });
    }
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const environment = parseReleaseEnvironment(process.argv[2]);
    deployCloudflareWorkers(environment);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
