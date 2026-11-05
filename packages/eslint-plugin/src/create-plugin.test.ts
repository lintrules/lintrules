import { Linter, type ESLint } from "eslint";
import tsParser from "@typescript-eslint/parser";
import { cpSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createPlugin } from "./create-plugin.js";

const RULES = join(import.meta.dirname, "../../../rules");

const rulesWith = (ids: string[], change?: (dir: string) => void) => {
  const dir = mkdtempSync(join(tmpdir(), "lintrules-plugin-"));
  for (const id of ids) cpSync(join(RULES, id), join(dir, id), { recursive: true });
  change?.(dir);
  return dir;
};

const lint = (rulesDir: string, code: string, rules: Linter.RulesRecord, filename = "file.ts") => {
  const plugin = createPlugin(rulesDir);
  return new Linter().verify(
    code,
    [
      {
        files: ["**/*.ts"],
        languageOptions: { parser: tsParser },
        plugins: { lintrules: plugin as unknown as ESLint.Plugin },
        rules,
      },
    ],
    filename,
  );
};

describe("createPlugin", () => {
  it("enables each installed rule for the linters it lists, plus rule-error", () => {
    const plugin = createPlugin(rulesWith(["no-em-dash", "no-unchecked-cast"]));
    expect(plugin.installedRules("oxlint")).toEqual({ "lintrules/rule-error": "error", "lintrules/no-em-dash": "error" });
    expect(plugin.configs.installed("eslint", { severity: "warn" }).rules).toEqual({
      "lintrules/rule-error": "error",
      "lintrules/no-em-dash": "warn",
      "lintrules/no-unchecked-cast": "warn",
    });
  });

  it("reports a failing check.js under rule-error when that rule is on", () => {
    const dir = rulesWith(["max-comment-lines"], (d) => writeFileSync(join(d, "max-comment-lines/check.js"), "function check( {"));
    const messages = lint(dir, "// one\n", { "lintrules/max-comment-lines": "error", "lintrules/rule-error": "error" });
    expect(messages.map((m) => [m.ruleId, m.message.split(":")[0]])).toEqual([
      ["lintrules/rule-error", "lintrules rule error in max-comment-lines"],
    ]);
  });

  it("reports a failing check.js under its own id when rule-error is off", () => {
    const dir = rulesWith(["max-comment-lines"], (d) => writeFileSync(join(d, "max-comment-lines/check.js"), "function check( {"));
    const messages = lint(dir, "// one\n", { "lintrules/max-comment-lines": "error" });
    expect(messages.map((m) => m.ruleId)).toEqual(["lintrules/max-comment-lines"]);
  });

  it("turns an unreadable rule folder into a rule that reports its error", () => {
    const dir = rulesWith(["no-em-dash"], (d) => writeFileSync(join(d, "no-em-dash/lintrule.json"), "{"));
    const messages = lint(dir, "const a = 1;\n", { "lintrules/no-em-dash": "error" });
    expect(messages[0]?.message).toMatch(/^lintrules rule error: no-em-dash: .*lintrule.json/);
  });
});

describe("exceptions", () => {
  const dir = rulesWith(["no-call-order-assertion"]);
  const cwd = "/repo";
  const run = (filename: string, code: string) =>
    new Linter({ cwd }).verify(
      code,
      [
        {
          files: ["**/*.ts"],
          languageOptions: { parser: tsParser },
          plugins: { lintrules: createPlugin(dir) as unknown as ESLint.Plugin },
          rules: {
            "lintrules/no-call-order-assertion": [
              "error",
              { exceptions: [{ file: "src/legacy.test.ts", reason: "asserts call order on fakes" }] },
            ],
          },
        },
      ],
      `${cwd}/${filename}`,
    );
  const breaking = "mock.invocationCallOrder[0];\n";

  it("skips a listed file that still breaks the rule", () => {
    expect(run("src/legacy.test.ts", breaking)).toEqual([]);
  });

  it("still reports files that are not listed", () => {
    expect(run("src/other.test.ts", breaking)).toHaveLength(1);
  });

  it("reports a listed file once it no longer breaks the rule", () => {
    expect(run("src/legacy.test.ts", "export const ok = 1;\n").map((m) => m.message)).toEqual([
      "src/legacy.test.ts is listed as an exception but no longer breaks this rule. Remove it from the rule's exceptions.",
    ]);
  });
});
