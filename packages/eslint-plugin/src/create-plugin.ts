import type { ESLint, Linter, Rule } from "eslint";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { loadRulePackage } from "./load-rule-package.js";
import { toEslintRule } from "./to-eslint-rule.js";
import { ruleErrorRule } from "./rule-error-rule.js";
import { pluginVersion } from "./plugin-version.js";

type LinterName = "eslint" | "oxlint";
type Severity = "error" | "warn";

const brokenRule = (message: string): Rule.RuleModule => ({
  meta: { type: "problem", schema: [] },
  create: (context) => ({
    Program: (program) => context.report({ node: program, message: `lintrules rule error: ${message}` }),
  }),
});

const loadDir = (rulesDir: string) => {
  if (!existsSync(rulesDir)) return [];
  return readdirSync(rulesDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith("."))
    .map((d) => ({ name: d.name, pkg: loadRulePackage(join(rulesDir, d.name)) }));
};

export const createPlugin = (rulesDir: string) => {
  const loaded = loadDir(rulesDir);
  const entries = loaded.map(({ name, pkg }) =>
    pkg.ok
      ? { id: pkg.value.manifest.id, linters: pkg.value.manifest.linters as LinterName[], rule: toEslintRule(pkg.value) }
      : { id: name, linters: ["eslint", "oxlint"] as LinterName[], rule: brokenRule(`${name}: ${pkg.error}`) },
  );
  const rules: Record<string, Rule.RuleModule> = {
    "rule-error": ruleErrorRule,
    ...Object.fromEntries(entries.map((e) => [e.id, e.rule])),
  };

  const installedRules = (linter: LinterName, opts: { severity?: Severity } = {}) => ({
    "lintrules/rule-error": "error" as Severity,
    ...Object.fromEntries(
      entries.filter((e) => e.linters.includes(linter)).map((e) => [`lintrules/${e.id}`, opts.severity ?? "error"]),
    ),
  });

  const plugin = {
    meta: { name: "@lintrules/eslint-plugin", version: pluginVersion },
    rules,
    installedRules,
    configs: {
      installed: (linter: LinterName = "eslint", opts: { severity?: Severity } = {}): Linter.Config => ({
        name: "lintrules/installed",
        plugins: { lintrules: plugin as unknown as ESLint.Plugin },
        rules: installedRules(linter, opts),
      }),
    },
  };
  return plugin;
};
