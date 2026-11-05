import type { Rule } from "eslint";
import { realpathSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve } from "node:path";

const realpath = (path: string) => {
  try {
    return realpathSync(path);
  } catch {
    return null;
  }
};

const isInside = (root: string, path: string) => {
  const rel = relative(root, path);
  return !rel.startsWith("..") && !isAbsolute(rel);
};

// Paths resolve from the linted file and may not leave the project, symlinks included,
// so a rule learns nothing about the machine outside it.
export const fileExists = (context: Rule.RuleContext) => (path: unknown) => {
  if (typeof path !== "string" || isAbsolute(path)) throw new Error("fileExists(path) takes a relative path");
  const root = realpath(context.cwd) ?? context.cwd;
  const target = resolve(dirname(context.filename), path);
  if (!isInside(resolve(context.cwd), target)) return false;
  const real = realpath(target);
  return real !== null && isInside(root, real);
};
