import { rmSync } from "node:fs";
import { extname } from "node:path";
import { createMatcher, createSandbox, languages, loadRulePackage } from "@lintrules/eslint-plugin/internal";
import { readFixtures } from "./read-fixtures.js";
import { stageRule } from "./stage-rule.js";
import { runEslint } from "./run-eslint.js";
import { localOxlint, runOxlint, type OxlintHost } from "./run-oxlint.js";
import { checkLibraries } from "./check-libraries.js";
import { pluginVersion } from "./plugin-version.js";

type Pkg = Extract<ReturnType<typeof loadRulePackage>, { ok: true }>["value"];
type Fixtures = ReturnType<typeof readFixtures>;
type FileResult = { path: string; reports: { rule: string; line: number; message: string }[]; output: string | null };

const newer = (a: string, b: string) => {
  const [x, y] = [a, b].map((v) => v.split("-")[0]!.split(".").map(Number));
  for (let i = 0; i < 3; i++) if (x![i] !== y![i]) return x![i]! > y![i]!;
  return false;
};

const checkManifest = ({ manifest, spec, checkSource }: Pkg) => {
  const problems: string[] = [];
  if (manifest.helpers.includes("typeOf") && manifest.linters.join() !== "eslint")
    problems.push('linters: a rule that uses typeOf must list only "eslint" (Oxlint has no type information for JS plugins)');
  if (manifest.helpers.length > 0 && checkSource === null) problems.push("helpers: listed, but the rule has no check.js to call them");
  if (spec.fix !== undefined && manifest.fixKind === undefined) problems.push('fixKind: rule.yml has a fix, so set fixKind to "fix" or "suggestion"');
  if (spec.fix === undefined && manifest.fixKind !== undefined) problems.push("fixKind: set, but rule.yml has no fix");
  if (manifest.plugin && newer(manifest.plugin, pluginVersion))
    problems.push(`plugin: needs @lintrules/eslint-plugin ${manifest.plugin}, this validator has ${pluginVersion}`);
  return problems;
};

const checkMatcher = ({ manifest, spec }: Pkg) => {
  const matcher = createMatcher(spec, "validate");
  const byName = new Map(Object.values(languages).map((l) => [l.name, l.lang] as const));
  return manifest.languages.flatMap((name) => {
    const compiled = matcher.compile(byName.get(name)!);
    return compiled.ok ? [] : [`rule.yml: ${compiled.error}`];
  });
};

const checkSandbox = ({ manifest, checkSource }: Pkg) => {
  if (checkSource === null) return [];
  const stubs = Object.fromEntries(manifest.helpers.map((h) => [h, () => null]));
  const sandbox = createSandbox(checkSource, stubs);
  return sandbox.ok ? [] : [`check.js: ${sandbox.error}`];
};

const checkFixtureShape = ({ manifest, spec }: Pkg, fixtures: Fixtures) => {
  const problems: string[] = [];
  if (fixtures.valid.length === 0) problems.push("fixtures: add at least one file under fixtures/valid/");
  if (fixtures.invalid.length === 0) problems.push("fixtures: add at least one file under fixtures/invalid/");
  for (const f of [...fixtures.valid, ...fixtures.invalid]) {
    const language = languages[extname(f.path) as keyof typeof languages];
    if (!language || !manifest.languages.includes(language.name))
      problems.push(`fixtures: ${f.path} is ${language?.name ?? "an unknown language"}, which the manifest does not list`);
  }
  for (const f of fixtures.invalid) {
    if (f.expected.length === 0) problems.push(`fixtures: ${f.path} has no // expect marker`);
    if (spec.fix !== undefined && f.fixed === null) problems.push(`fixtures: ${f.path} needs a .fixed sibling showing the fixed code`);
  }
  for (const f of fixtures.valid) if (f.expected.length > 0) problems.push(`fixtures: ${f.path} is valid but has a // expect marker`);
  return problems;
};

const compareReports = (linter: string, id: string, fixtures: Fixtures, results: FileResult[]) => {
  const problems: string[] = [];
  const byPath = new Map(results.map((r) => [r.path, r]));
  for (const f of [...fixtures.valid, ...fixtures.invalid]) {
    const reports = byPath.get(f.path)?.reports ?? [];
    for (const r of reports.filter((r) => r.rule === "lintrules/rule-error" || r.message.startsWith("lintrules rule error")))
      problems.push(`${linter}: ${f.path}: ${r.message}`);
    const got = [...new Set(reports.filter((r) => r.rule === `lintrules/${id}`).map((r) => r.line))].sort((a, b) => a - b);
    const missed = f.expected.filter((l) => !got.includes(l));
    const extra = got.filter((l) => !f.expected.includes(l));
    if (missed.length) problems.push(`${linter}: ${f.path}: expected a report on line ${missed.join(", ")}, got none`);
    if (extra.length) problems.push(`${linter}: ${f.path}: unexpected report on line ${extra.join(", ")}`);
  }
  return problems;
};

const compareFixes = (linter: string, fixtures: Fixtures, results: FileResult[]) => {
  const byPath = new Map(results.map((r) => [r.path, r]));
  return fixtures.invalid.flatMap((f) => {
    if (f.fixed === null) return [];
    const output = byPath.get(f.path)?.output;
    return output === f.fixed ? [] : [`${linter}: ${f.path}: the fixed output does not match its .fixed file:\n${output ?? "(no output)"}`];
  });
};

const runLinter = async (linter: "eslint" | "oxlint", pkg: Pkg, fixtures: Fixtures, mode: "check" | "fix" | "suggest", oxlint: OxlintHost) => {
  const { id, helpers } = pkg.manifest;
  const stage = stageRule(pkg.dir, id, fixtures);
  try {
    if (linter === "eslint") return { ok: true as const, value: await runEslint(stage, id, helpers.includes("typeOf"), mode) };
    return await runOxlint(stage, id, mode, oxlint);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
};

export type { OxlintHost };

/** Checks one rule folder. `oxlint` picks where Oxlint runs; it defaults to a child process here. */
export const validateRule = async (dir: string, opts: { offline: boolean; oxlint?: OxlintHost }) => {
  const oxlint = opts.oxlint ?? localOxlint;
  const loaded = loadRulePackage(dir);
  if (!loaded.ok) return { id: dir, problems: [loaded.error] };
  const pkg = loaded.value;
  const fixtures = readFixtures(dir);
  const problems = [
    ...checkManifest(pkg),
    ...checkMatcher(pkg),
    ...checkSandbox(pkg),
    ...checkFixtureShape(pkg, fixtures),
    ...(await checkLibraries(pkg.manifest.libraries, fixtures, opts.offline)),
  ];
  if (problems.length > 0) return { id: pkg.manifest.id, problems };

  for (const linter of pkg.manifest.linters) {
    const checked = await runLinter(linter, pkg, fixtures, "check", oxlint);
    if (!checked.ok) {
      problems.push(`${linter}: ${checked.error}`);
      continue;
    }
    problems.push(...compareReports(linter, pkg.manifest.id, fixtures, checked.value));
    if (pkg.manifest.fixKind === undefined) continue;
    const fixed = await runLinter(linter, pkg, fixtures, pkg.manifest.fixKind === "fix" ? "fix" : "suggest", oxlint);
    if (fixed.ok) problems.push(...compareFixes(linter, fixtures, fixed.value));
    else problems.push(`${linter}: ${fixed.error}`);
  }
  return { id: pkg.manifest.id, problems };
};
