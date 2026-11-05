import { Linter, type ESLint } from "eslint";
import tsParser from "@typescript-eslint/parser";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";

const RULES = join(import.meta.dirname, "../../../rules");

it("serves a second lint of the same text from the cache, with the same reports", async () => {
  const cache = mkdtempSync(join(tmpdir(), "lintrules-cache-"));
  vi.stubEnv("LINTRULES_CACHE", cache);
  vi.resetModules();
  const { createPlugin } = await import("./create-plugin.js");
  const rulesDir = mkdtempSync(join(tmpdir(), "lintrules-rules-"));
  cpSync(join(RULES, "no-em-dash"), join(rulesDir, "no-em-dash"), { recursive: true });
  const run = () =>
    new Linter().verify(
      'export const a = "x \u2014 y";\n',
      [{ files: ["**/*.ts"], languageOptions: { parser: tsParser }, plugins: { lintrules: createPlugin(rulesDir) as unknown as ESLint.Plugin }, rules: { "lintrules/no-em-dash": "error" } }],
      "a.ts",
    );
  const first = run();
  const entries = readdirSync(cache, { recursive: true }).filter((f) => String(f).endsWith(".json"));
  expect(entries).toHaveLength(2);
  expect(run()).toEqual(first);
  expect(first.map((m) => m.line)).toEqual([1]);
});

it("caches check.js results for rules whose helpers read only the file", async () => {
  const cache = mkdtempSync(join(tmpdir(), "lintrules-cache-"));
  vi.stubEnv("LINTRULES_CACHE", cache);
  vi.resetModules();
  const { createPlugin } = await import("./create-plugin.js");
  const rulesDir = mkdtempSync(join(tmpdir(), "lintrules-rules-"));
  for (const id of ["max-comment-lines", "no-unexplained-as-never"])
    cpSync(join(RULES, id), join(rulesDir, id), { recursive: true });
  const code = "// a\n// b\n// c\n// d\n\nexport const x = 1 as never;\n";
  const run = () =>
    new Linter().verify(
      code,
      [{ files: ["**/*.ts"], languageOptions: { parser: tsParser }, plugins: { lintrules: createPlugin(rulesDir) as unknown as ESLint.Plugin }, rules: { "lintrules/max-comment-lines": "error", "lintrules/no-unexplained-as-never": "error" } }],
      "a.ts",
    );
  const first = run();
  expect(first.map((m) => [m.ruleId, m.line])).toEqual([
    ["lintrules/max-comment-lines", 1],
    ["lintrules/no-unexplained-as-never", 6],
  ]);
  const entries = readdirSync(cache, { recursive: true }).filter((f) => String(f).endsWith(".json"));
  expect(entries).toHaveLength(4);
  expect(run()).toEqual(first);
});

it("never caches a check.js result that depends on other files", async () => {
  const cache = mkdtempSync(join(tmpdir(), "lintrules-cache-"));
  vi.stubEnv("LINTRULES_CACHE", cache);
  vi.resetModules();
  const { createPlugin } = await import("./create-plugin.js");
  const rulesDir = mkdtempSync(join(tmpdir(), "lintrules-rules-"));
  const dir = join(rulesDir, "needs-test-file");
  mkdirSync(dir);
  writeFileSync(join(dir, "rule.yml"), "rule:\n  kind: program\n");
  writeFileSync(join(dir, "check.js"), 'function check(m, h) { return h.fileExists("./a.test.ts") ? [] : m; }\n');
  writeFileSync(
    join(dir, "lintrule.json"),
    JSON.stringify({ id: "needs-test-file", version: "1.0.0", summary: "s", guards: "g", languages: ["TypeScript"], linters: ["eslint"], helpers: ["fileExists"], message: "add a test", license: "MIT" }),
  );
  const project = mkdtempSync(join(tmpdir(), "lintrules-project-"));
  const run = () =>
    new Linter({ cwd: project }).verify(
      "export const x = 1;\n",
      [{ files: ["**/*.ts"], languageOptions: { parser: tsParser }, plugins: { lintrules: createPlugin(rulesDir) as unknown as ESLint.Plugin }, rules: { "lintrules/needs-test-file": "error" } }],
      join(project, "a.ts"),
    );
  expect(run()).toHaveLength(1);
  writeFileSync(join(project, "a.test.ts"), "");
  expect(run()).toHaveLength(0);
});
