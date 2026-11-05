import { ESLint, type Linter } from "eslint";
import tsParser from "@typescript-eslint/parser";
import { createPlugin } from "@lintrules/eslint-plugin/internal";
import { join, relative, sep } from "node:path";

type Mode = "check" | "fix" | "suggest";

const applySuggestions = (source: string, messages: Linter.LintMessage[]) =>
  messages
    .flatMap((m) => (m.suggestions?.[0] ? [m.suggestions[0].fix] : []))
    .sort((a, b) => b.range[0] - a.range[0])
    .reduce((text, fix) => text.slice(0, fix.range[0]) + fix.text + text.slice(fix.range[1]), source);

export const runEslint = async (stage: string, id: string, typed: boolean, mode: Mode) => {
  const plugin = createPlugin(join(stage, "rules"));
  const eslint = new ESLint({
    cwd: stage,
    overrideConfigFile: true,
    fix: mode === "fix",
    overrideConfig: [
      {
        files: ["**/*.{ts,mts,cts,tsx,js,mjs,cjs,jsx}"],
        languageOptions: {
          parser: tsParser,
          parserOptions: {
            ecmaFeatures: { jsx: true },
            ...(typed ? { projectService: true, tsconfigRootDir: stage } : {}),
          },
        },
        plugins: { lintrules: plugin as unknown as ESLint.Plugin },
        rules: { [`lintrules/${id}`]: "error", "lintrules/rule-error": "error" },
      },
    ],
  });
  const results = await eslint.lintFiles(["fixtures"]);
  return results.map((r) => ({
    path: relative(join(stage, "fixtures"), r.filePath).split(sep).join("/"),
    reports: r.messages.map((m) => ({ rule: m.ruleId ?? "", line: m.line, message: m.message })),
    output: mode === "fix" ? (r.output ?? r.source ?? null) : mode === "suggest" ? applySuggestions(r.source ?? "", r.messages) : null,
  }));
};
