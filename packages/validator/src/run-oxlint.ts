import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

type Mode = "check" | "fix" | "suggest";
type Diagnostic = { code?: string; filename: string; message: string; labels?: { span: { line: number } }[] };

/**
 * Where Oxlint runs. `run` lints a staged rule: it runs Oxlint with `args` in a copy of `stage`, with
 * LINTRULES_DIR set to that copy's rules folder and LINTRULES_CACHE=0, and leaves the fixtures as
 * Oxlint left them back in `stage/fixtures`. It throws only when the host itself is unavailable.
 */
export type OxlintHost = {
  /** The @lintrules/eslint-plugin entry file, as a path Oxlint can load where it runs. */
  pluginEntry: string;
  run: (stage: string, args: string[]) => Promise<{ stdout: string; stderr: string }>;
};

// Oxlint runs untrusted rules' fixtures, and the validator also runs inside the registry server, so the
// child gets only what it needs to start on each OS, never the caller's secrets.
const PASSED_THROUGH = ["PATH", "Path", "SystemRoot", "SYSTEMROOT", "windir", "TEMP", "TMP", "TMPDIR", "HOME", "USERPROFILE", "LANG"];
const childEnv = () => Object.fromEntries(PASSED_THROUGH.flatMap((k) => (process.env[k] === undefined ? [] : [[k, process.env[k]]])));

const require = createRequire(import.meta.url);
const oxlintBin = join(dirname(require.resolve("oxlint/package.json")), "bin", "oxlint");

/** Oxlint as a child process on this machine. */
export const localOxlint: OxlintHost = {
  pluginEntry: fileURLToPath(import.meta.resolve("@lintrules/eslint-plugin")),
  run: async (stage, args) => {
    // Through node, not the bin script: Windows cannot run a file by its shebang.
    const run = spawnSync(process.execPath, [oxlintBin, ...args], {
      cwd: stage,
      encoding: "utf8",
      env: { ...childEnv(), LINTRULES_DIR: join(stage, "rules"), LINTRULES_CACHE: "0" },
    });
    return { stdout: run.stdout ?? "", stderr: run.error?.message ?? run.stderr ?? "" };
  },
};

const listFiles = (dir: string): string[] =>
  readdirSync(dir, { recursive: true, withFileTypes: true }).filter((d) => d.isFile()).map((d) => join(d.parentPath, d.name));

export const runOxlint = async (stage: string, id: string, mode: Mode, host: OxlintHost) => {
  writeFileSync(
    join(stage, ".oxlintrc.json"),
    JSON.stringify({
      plugins: [],
      categories: { correctness: "off" },
      jsPlugins: [{ name: "lintrules", specifier: host.pluginEntry }],
      rules: { [`lintrules/${id}`]: "error", "lintrules/rule-error": "error" },
    }),
  );
  const fixFlags = mode === "fix" ? ["--fix"] : mode === "suggest" ? ["--fix-suggestions"] : [];
  const run = await host.run(stage, ["-c", ".oxlintrc.json", "--format", "json", ...fixFlags, "fixtures"]);
  const parsed = (() => {
    try {
      return JSON.parse(run.stdout) as { diagnostics: Diagnostic[] };
    } catch {
      return null;
    }
  })();
  if (!parsed) {
    const why = (run.stderr || run.stdout || "no output").trim();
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
