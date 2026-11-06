import type { Rule } from "eslint";
import { relative, sep } from "node:path";

// The linted file's path from the project root, with forward slashes on every OS, so a rule can
// match on where a file lives without learning anything outside the project.
export const filePath = (context: Rule.RuleContext) => () => relative(context.cwd, context.filename).split(sep).join("/");
