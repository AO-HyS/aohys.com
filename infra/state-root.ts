// Alchemy local state root validation (ALCHEMY_STATE_DIR) on its real path.
// Ensures state always lives outside the repository and never inside `.alchemy`
// so no accidental state file can be committed or opened by default local backend.

import { realpathSync } from "node:fs";
import path from "node:path";

const LOCAL_BACKEND_DIR = ".alchemy";

/** True when `child` is `parent` or inside it, comparing whole path segments. */
export function within(parent: string, child: string): boolean {
  const inside = path.relative(parent, child);
  return (
    inside === "" ||
    (inside !== ".." &&
      !inside.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(inside))
  );
}

/**
 * Resolves symbolic links on the deepest existing ancestor of `target`,
 * preserving any not-yet-created trailing segments.
 */
export function canonicalPath(target: string): string {
  const missing: string[] = [];
  let current = path.resolve(target);
  for (;;) {
    try {
      return path.join(realpathSync.native(current), ...missing.toReversed());
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== "ENOENT" && code !== "ENOTDIR") throw error;
    }
    const parent = path.dirname(current);
    if (parent === current) return path.join(current, ...missing.toReversed());
    missing.push(path.basename(current));
    current = parent;
  }
}

export type StateRoot =
  | { readonly root: string }
  | { readonly problem: string };

/**
 * Validates ALCHEMY_STATE_DIR: must be absolute, outside the repository real
 * path, and contain no `.alchemy` segment.
 */
export function resolveStateRoot(
  value: string | undefined,
  repoRoot: string,
): StateRoot {
  if (value === undefined || value.trim() === "") {
    return {
      problem:
        "ALCHEMY_STATE_DIR is required (set an absolute path outside the repo)",
    };
  }
  if (!path.isAbsolute(value)) {
    return { problem: `ALCHEMY_STATE_DIR must be absolute: ${value}` };
  }
  const root = canonicalPath(value);
  if (within(canonicalPath(repoRoot), root)) {
    return {
      problem: `ALCHEMY_STATE_DIR must be outside the repository: ${root}`,
    };
  }
  const segments = [
    ...path.resolve(value).split(path.sep),
    ...root.split(path.sep),
  ];
  if (segments.includes(LOCAL_BACKEND_DIR)) {
    return {
      problem: `ALCHEMY_STATE_DIR must not be or be inside a ${LOCAL_BACKEND_DIR} directory: ${root}`,
    };
  }
  return { root };
}
