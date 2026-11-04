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

const FILE_ONLY_HELPERS = new Set(["comments"]);

type HostHelperFactory = (context: Rule.RuleContext) => (...args: unknown[]) => unknown;

export const toEslintRule = (pkg: RulePackage): Rule.RuleModule => {
  const { manifest, spec, checkSource } = pkg;
  const ruleKey = matchCache.key(`${pluginVersion}\n${JSON.stringify(spec)}`);
  const matcher = createMatcher(spec, ruleKey);
  // A fresh sandbox per file makes check.js a function of its input. When every helper it calls
  // reads only the file text, its result can be cached by that text too.
  const checkKey =
    checkSource !== null && manifest.helpers.every((h) => FILE_ONLY_HELPERS.has(h))
      ? matchCache.key(`${ruleKey}\n${checkSource}`)
      : null;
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

          let kept: { i: number; at?: [number, number] }[] = matches.map((_, i) => ({ i }));
          const text = context.sourceCode.text;
          const cachedKeep = checkKey === null ? undefined : matchCache.read(`${checkKey}-${language.lang}`, text);
          if (Array.isArray(cachedKeep)) kept = cachedKeep as typeof kept;
          else if (checkSource !== null) {
            sandbox ??= createSandbox(checkSource, helpers);
            if (!sandbox.ok) return failWith(context, manifest.id, sandbox.error);
            current.context = context;
            const picked = sandbox.value(matches);
            current.context = null;
            if (!picked.ok) return failWith(context, manifest.id, picked.error);
            kept = picked.value;
            if (checkKey !== null) matchCache.write(`${checkKey}-${language.lang}`, text, kept);
          }

          for (const { i, at } of kept) {
            const m = matches[i]!;
            const fix =
              m.fixText === null ? null : (fixer: Rule.RuleFixer) => fixer.replaceTextRange([m.start, m.end], m.fixText!);
            const loc = at
              ? { start: context.sourceCode.getLocFromIndex(m.start + at[0]), end: context.sourceCode.getLocFromIndex(m.start + at[1]) }
              : { start: { line: m.startLine, column: m.startCol }, end: { line: m.endLine, column: m.endCol } };
            context.report({
              loc,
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
