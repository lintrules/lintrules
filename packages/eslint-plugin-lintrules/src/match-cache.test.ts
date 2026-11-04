import { Linter, type ESLint } from "eslint";
import tsParser from "@typescript-eslint/parser";
import { cpSync, mkdtempSync, readdirSync } from "node:fs";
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
      'export const a = "x — y";\n',
      [{ files: ["**/*.ts"], languageOptions: { parser: tsParser }, plugins: { lintrules: createPlugin(rulesDir) as unknown as ESLint.Plugin }, rules: { "lintrules/no-em-dash": "error" } }],
      "a.ts",
    );
  const first = run();
  const entries = readdirSync(cache, { recursive: true }).filter((f) => String(f).endsWith(".json"));
  expect(entries).toHaveLength(1);
  expect(run()).toEqual(first);
  expect(first.map((m) => m.line)).toEqual([1]);
});
