import type { Rule } from "eslint";
import { existsSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve } from "node:path";

// Paths resolve from the linted file and may not leave the project, so a rule learns nothing outside it.
export const fileExists = (context: Rule.RuleContext) => (path: unknown) => {
  if (typeof path !== "string" || isAbsolute(path)) throw new Error("fileExists(path) takes a relative path");
  const root = context.cwd;
  const target = resolve(dirname(context.filename), path);
  const inside = relative(root, target);
  if (inside.startsWith("..") || isAbsolute(inside)) return false;
  return existsSync(target);
};
