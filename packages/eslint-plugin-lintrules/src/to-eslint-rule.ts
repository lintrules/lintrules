import type { Rule } from "eslint";
import { extname } from "node:path";
import type { loadRulePackage } from "./load-rule-package.js";
import { createMatcher } from "./matcher.js";
import { createSandbox } from "./sandbox.js";
import { coreHelpers } from "./helpers/index.js";
import { languages } from "./languages.js";
import { ruleErrors } from "./rule-errors.js";
import { matchCache } from "./match-cache.js";
import { pluginVersion } from "./plugin-version.js";

type RulePackage = Extract<ReturnType<typeof loadRulePackage>, { ok: true }>["value"];

const failWith = (context: Rule.RuleContext, id: string, message: string) => {
  const text = `lintrules rule error in ${id}: ${message}`;
  if (!ruleErrors.add(context.filename, text)) context.report({ loc: { line: 1, column: 0 }, message: text });
};

type HostHelperFactory = (context: Rule.RuleContext) => (...args: unknown[]) => unknown;

export const toEslintRule = (pkg: RulePackage): Rule.RuleModule => {
  const { manifest, spec, checkSource } = pkg;
  const matcher = createMatcher(spec, matchCache.key(`${pluginVersion}\n${JSON.stringify(spec)}`));
  const current: { context: Rule.RuleContext | null } = { context: null };
  const helpers = Object.fromEntries(
    manifest.helpers.map((name) => [name, (...args: unknown[]) => (coreHelpers[name] as HostHelperFactory)(current.context!)(...args)]),
  );
  let sandbox: ReturnType<typeof createSandbox> | null = null;

  return {
    meta: {
      type: "problem",
      docs: { description: manifest.summary },
      schema: [],
      ...(spec.fix && manifest.fixKind === "fix" ? { fixable: "code" as const } : {}),
      ...(spec.fix && manifest.fixKind === "suggestion" ? { hasSuggestions: true } : {}),
    },
    create(context) {
      const language = languages[extname(context.filename) as keyof typeof languages];
      if (!language || !manifest.languages.includes(language.name)) return {};
      return {
        Program() {
          const found = matcher.find(context.sourceCode.text, language.lang);
          if (!found.ok) return failWith(context, manifest.id, found.error);
          const matches = found.value;
          if (matches.length === 0) return;

          let kept = matches.map((_, i) => i);
          if (checkSource !== null) {
            sandbox ??= createSandbox(checkSource, helpers);
            if (!sandbox.ok) return failWith(context, manifest.id, sandbox.error);
            current.context = context;
            const picked = sandbox.value(matches);
            current.context = null;
            if (!picked.ok) return failWith(context, manifest.id, picked.error);
            kept = picked.value;
          }

          for (const i of kept) {
            const m = matches[i]!;
            const fix =
              m.fixText === null ? null : (fixer: Rule.RuleFixer) => fixer.replaceTextRange([m.start, m.end], m.fixText!);
            context.report({
              loc: { start: { line: m.startLine, column: m.startCol }, end: { line: m.endLine, column: m.endCol } },
              message: manifest.message,
              ...(fix && manifest.fixKind === "fix" ? { fix } : {}),
              ...(fix && manifest.fixKind === "suggestion" ? { suggest: [{ desc: "Apply the rule's fix", fix }] } : {}),
            });
          }
        },
      };
    },
  };
};
