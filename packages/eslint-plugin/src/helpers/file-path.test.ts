import type { Rule } from "eslint";
import { join } from "node:path";
import { expect, it } from "vitest";
import { filePath } from "./file-path.js";

it("gives the linted file's path from the project root with forward slashes", () => {
  const root = join("/", "work", "project");
  const context = { cwd: root, filename: join(root, "src", "app", "page.tsx") } as Rule.RuleContext;
  expect(filePath(context)()).toBe("src/app/page.tsx");
});
