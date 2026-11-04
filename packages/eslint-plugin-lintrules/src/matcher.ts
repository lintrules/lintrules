import { parse, type Lang, type NapiConfig, type SgNode } from "@ast-grep/napi";
import type { z } from "zod";
import type { ruleSpecSchema } from "./rule-spec.schema.js";
import { prefilterFor } from "./prefilter.js";
import { matchCache } from "./match-cache.js";
import { ok } from "./result.js";
import { err } from "./err.js";

type Spec = z.infer<typeof ruleSpecSchema>;

const METAVAR = /\$\$\$([A-Z_][A-Z0-9_]*)|\$([A-Z_][A-Z0-9_]*)/g;

const spanOf = (node: SgNode) => {
  const r = node.range();
  return {
    text: node.text(),
    start: r.start.index,
    end: r.end.index,
    startLine: r.start.line + 1,
    startCol: r.start.column,
    endLine: r.end.line + 1,
    endCol: r.end.column,
  };
};

const metavariablesOf = (spec: Spec) => {
  const singles = new Set<string>();
  const multis = new Set<string>();
  for (const m of JSON.stringify(spec).matchAll(METAVAR)) {
    if (m[1]) multis.add(m[1]);
    if (m[2]) singles.add(m[2]);
  }
  return { singles: [...singles], multis: [...multis] };
};

// A fix applies only to a match that binds every metavariable its template names, so one rule can
// report several shapes and fix only the ones the template fits.
const render = (template: string, node: SgNode) => {
  const names = [...template.matchAll(METAVAR)];
  const bound = names.every((m) => (m[1] ? true : node.getMatch(m[2]!) !== null));
  if (!bound) return null;
  return template.replace(METAVAR, (_, many: string | undefined, one: string) =>
    many
      ? node
          .getMultipleMatches(many)
          .map((n) => n.text())
          .join("")
      : (node.getMatch(one)?.text() ?? ""),
  );
};

// Every lintrules rule sees the same file in turn, so the last parse is shared.
let lastParse: { lang: Lang; text: string; root: SgNode } | null = null;
const rootFor = (lang: Lang, text: string) => {
  if (lastParse?.lang !== lang || lastParse.text !== text) lastParse = { lang, text, root: parse(lang, text).root() };
  return lastParse.root;
};

const compiles = (lang: Lang, config: Record<string, unknown>) => {
  try {
    parse(lang, "").root().findAll(config as unknown as NapiConfig);
    return true;
  } catch {
    return false;
  }
};

// A rule written for TypeScript can name a node kind that Tsx lacks (`type_assertion`).
// Drop the `any` branches the language cannot express; the rest must compile as written.
const configFor = (spec: Spec, lang: Lang) => {
  const base = {
    ...(spec.constraints ? { constraints: spec.constraints } : {}),
    ...(spec.utils ? { utils: spec.utils } : {}),
  };
  const whole = { ...base, rule: spec.rule };
  if (compiles(lang, whole)) return ok(whole as NapiConfig);
  const branches = Array.isArray(spec.rule.any) ? spec.rule.any : null;
  const kept = branches?.filter((b) => compiles(lang, { ...base, rule: { ...spec.rule, any: [b] } })) ?? [];
  if (kept.length === 0) return err(`rule.yml does not compile for ${lang}`);
  return ok({ ...base, rule: { ...spec.rule, any: kept } } as NapiConfig);
};

export const createMatcher = (spec: Spec, ruleKey: string) => {
  const mayMatch = prefilterFor(spec.rule);
  const { singles, multis } = metavariablesOf(spec);
  const configs = new Map<Lang, ReturnType<typeof configFor>>();
  const compiled = (lang: Lang) => {
    if (!configs.has(lang)) configs.set(lang, configFor(spec, lang));
    return configs.get(lang)!;
  };

  const toMatch = (node: SgNode) => ({
    kind: String(node.kind()),
    ...spanOf(node),
    vars: Object.fromEntries([
      ...singles.flatMap((name) => {
        const m = node.getMatch(name);
        return m ? [[name, spanOf(m)]] : [];
      }),
      ...multis.map((name) => [name, node.getMultipleMatches(name).map(spanOf)]),
    ]),
    fixText: spec.fix === undefined ? null : render(spec.fix, node),
  });
  type Match = ReturnType<typeof toMatch>;

  return {
    compile: compiled,
    find(text: string, lang: Lang) {
      if (!mayMatch(text)) return ok<Match[]>([]);
      const key = `${ruleKey}-${lang}`;
      const hit = matchCache.read(key, text);
      if (Array.isArray(hit)) return ok(hit as Match[]);
      const config = compiled(lang);
      if (!config.ok) return config;
      const matches = rootFor(lang, text).findAll(config.value).map(toMatch);
      matchCache.write(key, text, matches);
      return ok(matches);
    },
  };
};
