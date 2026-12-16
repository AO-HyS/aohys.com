import process from "node:process";

import {
  buildChangedValidationPlan,
  resolveChangedFiles,
  runChangedValidationPlan,
} from "./changed-validation-lib.mjs";

const baseRef = process.env.QUALITY_BASE_REF ?? "origin/develop";
const plan = buildChangedValidationPlan({
  changedFiles: resolveChangedFiles({ baseRef }),
  baseRef,
  baseCommands: [
    ["pnpm", ["exec", "oxlint", "."]],
    ["node", ["scripts/verify-foundation.mjs"]],
    ["pnpm", ["run", "strict:boundaries"]],
  ],
  fullCommands: [
    ["pnpm", ["run", "lint"]],
    ["pnpm", ["run", "typecheck"]],
    ["pnpm", ["run", "build"]],
  ],
  // Every affected package currently aliases `lint` to its TypeScript check.
  // Running `typecheck` as well repeated the same compiler invocation.
  affectedScripts: ["lint"],
  affectedPackageSelectors: [
    { prefix: "apps/dashboard", selector: "@aohys/dashboard" },
    { prefix: "apps/site", selector: "@aohys/site" },
    { prefix: "packages/backend", selector: "@aohys/backend" },
    { prefix: "packages/domain", selector: "...@aohys/domain" },
    { prefix: "packages/effect-convex", selector: "...@aohys/effect-convex" },
    { prefix: "packages/config", selector: "...@aohys/config" },
    { prefix: "packages/design-tokens", selector: "...@aohys/design-tokens" },
    { prefix: "packages/ui", selector: "...@aohys/ui" },
    { prefix: "packages/core", selector: "...@aohys/core" },
    { prefix: "packages/content-graph", selector: "...@aohys/content-graph" },
    { prefix: "packages/environment", selector: "...@aohys/environment" },
    { prefix: "packages/release-train", selector: "@aohys/release-train" },
  ],
  uiPrefixes: ["apps/dashboard/src", "apps/site/src"],
  uiCommandPrefix: [
    ".agents/skills/impeccable/scripts/impeccable",
    ["detect", "--quiet", "--no-advisory"],
  ],
  architecturePrefixes: ["apps", "infra", "packages", "scripts"],
  architectureFiles: [
    "docs/architecture/compatibility-registry.json",
    "docs/workspace.md",
    "package.json",
    "pnpm-workspace.yaml",
  ],
  architectureCommands: [["pnpm", ["run", "architecture:fitness"]]],
});

console.log(JSON.stringify({ mode: "changed-validation", ...plan }, null, 2));
process.exit(runChangedValidationPlan(plan));
