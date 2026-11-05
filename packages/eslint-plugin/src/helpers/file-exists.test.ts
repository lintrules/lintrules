import type { Rule } from "eslint";
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { fileExists } from "./file-exists.js";

const project = () => {
  const outside = mkdtempSync(join(tmpdir(), "lintrules-outside-"));
  writeFileSync(join(outside, "secret.txt"), "x");
  const root = mkdtempSync(join(tmpdir(), "lintrules-project-"));
  mkdirSync(join(root, "src"));
  writeFileSync(join(root, "src", "a.ts"), "");
  writeFileSync(join(root, "src", "a.test.ts"), "");
  // A junction needs no admin rights on Windows; elsewhere the type is ignored.
  symlinkSync(outside, join(root, "src", "linked"), "junction");
  const context = { cwd: root, filename: join(root, "src", "a.ts") } as Rule.RuleContext;
  return { exists: fileExists(context), outside };
};

it("finds a file next to the linted file", () => {
  const { exists } = project();
  expect(exists("./a.test.ts")).toBe(true);
  expect(exists("./missing.ts")).toBe(false);
});

it("answers false for a path that leaves the project", () => {
  const { exists } = project();
  expect(exists("../../../../../../etc/hosts")).toBe(false);
});

it("answers false for a symlink that points outside the project", () => {
  const { exists } = project();
  expect(exists("./linked/secret.txt")).toBe(false);
});

it("refuses an absolute path", () => {
  const { exists, outside } = project();
  expect(() => exists(join(outside, "secret.txt"))).toThrow("fileExists(path) takes a relative path");
});
