import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { manifestSchema } from "./manifest.schema.js";
import { ruleSpecSchema } from "./rule-spec.schema.js";
import { ok } from "./result.js";
import { err } from "./err.js";

const readJson = (path: string) => {
  try {
    return ok<unknown>(JSON.parse(readFileSync(path, "utf8")));
  } catch (e) {
    return err(`${path}: ${(e as Error).message}`);
  }
};

const readYaml = (path: string) => {
  try {
    return ok<unknown>(parseYaml(readFileSync(path, "utf8")));
  } catch (e) {
    return err(`${path}: ${(e as Error).message}`);
  }
};

const issues = (error: { issues: { path: PropertyKey[]; message: string }[] }) =>
  error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`).join("; ");

export const loadRulePackage = (dir: string) => {
  const manifestJson = readJson(join(dir, "lintrule.json"));
  if (!manifestJson.ok) return manifestJson;
  const manifest = manifestSchema.safeParse(manifestJson.value);
  if (!manifest.success) return err(`lintrule.json: ${issues(manifest.error)}`);

  const specYaml = readYaml(join(dir, "rule.yml"));
  if (!specYaml.ok) return specYaml;
  const spec = ruleSpecSchema.safeParse(specYaml.value);
  if (!spec.success) return err(`rule.yml: ${issues(spec.error)}`);

  const checkPath = join(dir, "check.js");
  const checkSource = existsSync(checkPath) ? readFileSync(checkPath, "utf8") : null;
  return ok({ dir, manifest: manifest.data, spec: spec.data, checkSource });
};
