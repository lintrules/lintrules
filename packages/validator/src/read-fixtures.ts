import { existsSync, readdirSync, readFileSync } from "node:fs";
import { extname, join, sep } from "node:path";

const MARKER = /\s*\/\/ expect\b.*$/;
const LINTABLE = new Set([".ts", ".mts", ".cts", ".tsx", ".js", ".mjs", ".cjs", ".jsx"]);
const isFixed = (name: string) => /\.fixed\.[cm]?[jt]sx?$/.test(name);
const fixedNameOf = (name: string) => name.replace(/(\.[cm]?[jt]sx?)$/, ".fixed$1");

// `// expect` marks a line that must be reported. It is removed before linting, so a rule about
// comments never sees it, and only the text after the marker on that line changes.
const strip = (source: string) => {
  const expected: number[] = [];
  const lines = source.split("\n").map((line, i) => {
    if (!MARKER.test(line)) return line;
    expected.push(i + 1);
    return line.replace(MARKER, "");
  });
  return { source: lines.join("\n"), expected };
};

const readGroup = (dir: string, group: "valid" | "invalid") => {
  const root = join(dir, "fixtures", group);
  if (!existsSync(root)) return [];
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile() && LINTABLE.has(extname(d.name)) && !isFixed(d.name))
    .map((d) => {
      const rel = join(d.parentPath.slice(root.length + 1), d.name).split(sep).join("/");
      const fixedPath = join(root, fixedNameOf(rel));
      return {
        path: `${group}/${rel}`,
        ...strip(readFileSync(join(root, rel), "utf8")),
        fixed: existsSync(fixedPath) ? strip(readFileSync(fixedPath, "utf8")).source : null,
      };
    })
    .sort((a, b) => a.path.localeCompare(b.path));
};

export const readFixtures = (dir: string) => ({ valid: readGroup(dir, "valid"), invalid: readGroup(dir, "invalid") });
