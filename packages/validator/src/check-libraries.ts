import validateName from "validate-npm-package-name";
import type { readFixtures } from "./read-fixtures.js";

type Fixtures = ReturnType<typeof readFixtures>;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

const importsLibrary = (source: string, name: string) =>
  new RegExp(`(?:from\\s+|import\\s*\\(\\s*|require\\s*\\(\\s*|import\\s+)["']${escape(name)}(?:/[^"']*)?["']`).test(source);

const existsOnNpm = async (name: string) => {
  const url = `https://registry.npmjs.org/${name.replace("/", "%2F")}`;
  const res = await fetch(url, { headers: { accept: "application/vnd.npm.install-v1+json" } });
  if (res.status === 404) return { ok: true as const, value: false };
  if (!res.ok) return { ok: false as const, error: `npm registry answered ${res.status} for ${name}` };
  return { ok: true as const, value: true };
};

export const checkLibraries = async (libraries: string[], fixtures: Fixtures, offline: boolean) => {
  const problems: string[] = [];
  for (const name of libraries) {
    const valid = validateName(name);
    if (!valid.validForNewPackages && !valid.validForOldPackages) {
      problems.push(`libraries: "${name}" is not a valid npm package name`);
      continue;
    }
    if (!fixtures.invalid.some((f) => importsLibrary(f.source, name)))
      problems.push(`libraries: no invalid/ fixture imports "${name}", so nothing shows the rule is about it`);
    if (offline) continue;
    const found = await existsOnNpm(name);
    if (!found.ok) problems.push(`libraries: ${found.error}`);
    else if (!found.value) problems.push(`libraries: "${name}" does not exist on npm. Write the full name, scope included`);
  }
  return problems;
};
