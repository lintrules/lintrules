#!/usr/bin/env node
import { existsSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

// The validator must lint the fixtures, not read a cache another run wrote.
process.env.LINTRULES_CACHE = "0";
const { validateRule } = await import("./validate-rule.js");

const args = process.argv.slice(2);
const offline = args.includes("--offline");
const targets = args.filter((a) => !a.startsWith("--"));
if (targets.length === 0) {
  console.error("usage: lintrules-validate <rule-dir | rules-dir>... [--offline]");
  process.exit(2);
}

const ruleDirs = targets.flatMap((t) => {
  const dir = resolve(t);
  if (existsSync(join(dir, "lintrule.json"))) return [dir];
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(dir, d.name, "lintrule.json")))
    .map((d) => join(dir, d.name));
});

let failed = 0;
for (const dir of ruleDirs) {
  const { id, problems } = await validateRule(dir, { offline });
  if (problems.length === 0) {
    console.log(`✓ ${id}`);
    continue;
  }
  failed += 1;
  console.log(`✗ ${id}`);
  for (const p of problems) console.log(`    ${p.replaceAll("\n", "\n      ")}`);
}
console.log(`\n${ruleDirs.length - failed} of ${ruleDirs.length} rules pass`);
process.exit(failed === 0 ? 0 : 1);
