import { spawnSync } from "node:child_process";

// Oxlint runs untrusted rules' fixtures, and the validator also runs inside the registry server, so the
// child gets only what it needs to start on each OS, never the caller's secrets.
const PASSED_THROUGH = ["PATH", "Path", "SystemRoot", "SYSTEMROOT", "windir", "TEMP", "TMP", "TMPDIR", "HOME", "USERPROFILE", "LANG"];
const childEnv = () => Object.fromEntries(PASSED_THROUGH.flatMap((k) => (process.env[k] === undefined ? [] : [[k, process.env[k]]])));
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

type Mode = "check" | "fix" | "suggest";
type Diagnostic = { code?: string; filename: string; message: string; labels?: { span: { line: number } }[] };

const require = createRequire(import.meta.url);
const oxlintBin = join(dirname(require.resolve("oxlint/package.json")), "bin", "oxlint");
const pluginEntry = fileURLToPath(import.meta.resolve("@lintrules/eslint-plugin"));

const listFiles = (dir: string): string[] =>
  readdirSync(dir, { recursive: true, withFileTypes: true }).filter((d) => d.isFile()).map((d) => join(d.parentPath, d.name));

export const runOxlint = (stage: string, id: string, mode: Mode) => {
  writeFileSync(
    join(stage, ".oxlintrc.json"),
    JSON.stringify({
      plugins: [],
      categories: { correctness: "off" },
      jsPlugins: [{ name: "lintrules", specifier: pluginEntry }],
      rules: { [`lintrules/${id}`]: "error", "lintrules/rule-error": "error" },
    }),
  );
  const fixFlags = mode === "fix" ? ["--fix"] : mode === "suggest" ? ["--fix-suggestions"] : [];
  // Through node, not the bin script: Windows cannot run a file by its shebang. One thread, because
  // with JS plugins oxlint reserves 4 GiB of address space per thread, which a serverless function refuses.
  const run = spawnSync(process.execPath, [oxlintBin, "-c", ".oxlintrc.json", "--format", "json", "--threads=1", ...fixFlags, "fixtures"], {
    cwd: stage,
    encoding: "utf8",
    env: { ...childEnv(), LINTRULES_DIR: join(stage, "rules"), LINTRULES_CACHE: "0" },
  });
  const parsed = (() => {
    try {
      return JSON.parse(run.stdout) as { diagnostics: Diagnostic[] };
    } catch {
      return null;
    }
  })();
  if (!parsed) {
    const why = run.error?.message ?? (run.stderr || run.stdout || "no output").trim();
    return { ok: false as const, error: `oxlint failed: ${why.slice(0, 500)}` };
  }

  const byFile = new Map<string, { rule: string; line: number; message: string }[]>();
  for (const d of parsed.diagnostics) {
    const path = relative("fixtures", d.filename).split(/[\\/]/).join("/");
    const rule = /^lintrules\((.+)\)$/.exec(d.code ?? "")?.[1];
    const list = byFile.get(path) ?? [];
    list.push({ rule: rule ? `lintrules/${rule}` : (d.code ?? ""), line: d.labels?.[0]?.span.line ?? 0, message: d.message });
    byFile.set(path, list);
  }
  const files = listFiles(join(stage, "fixtures")).map((abs) => relative(join(stage, "fixtures"), abs).split(sep).join("/"));
  return {
    ok: true as const,
    value: files.map((path) => ({
      path,
      reports: byFile.get(path) ?? [],
      output: mode === "check" ? null : readFileSync(join(stage, "fixtures", path), "utf8"),
    })),
  };
};
