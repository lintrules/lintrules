import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { validateRule, type OxlintHost } from "./validate-rule.js";

const RULES = join(import.meta.dirname, "../../../rules");
const copies: string[] = [];

const copyRule = (id: string) => {
  const dir = join(mkdtempSync(join(tmpdir(), "lintrules-test-")), id);
  cpSync(join(RULES, id), dir, { recursive: true });
  copies.push(dir);
  return dir;
};
const edit = (dir: string, file: string, change: (text: string) => string) =>
  writeFileSync(join(dir, file), change(readFileSync(join(dir, file), "utf8")));
const editJson = (dir: string, change: (m: Record<string, unknown>) => void) =>
  edit(dir, "lintrule.json", (t) => {
    const m = JSON.parse(t) as Record<string, unknown>;
    change(m);
    return JSON.stringify(m);
  });

afterEach(() => {
  for (const dir of copies.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("validateRule", () => {
  it("passes a starter rule on both linters", async () => {
    expect((await validateRule(join(RULES, "no-call-order-assertion"), { offline: true })).problems).toEqual([]);
  });

  it("runs Oxlint where the caller says, and reports a host that cannot start it", async () => {
    const down: OxlintHost = { pluginEntry: "/nowhere/index.js", run: async () => ({ stdout: "", stderr: "out of capacity" }) };
    const { problems } = await validateRule(join(RULES, "no-call-order-assertion"), { offline: true, oxlint: down });
    expect(problems).toEqual(["oxlint: oxlint failed: out of capacity"]);
  });

  it("reports a valid file that carries a marker", async () => {
    const dir = copyRule("no-call-order-assertion");
    edit(dir, "fixtures/valid/outcome.test.ts", (t) => t.replace("save({ id: 1 });", "save({ id: 1 }); // expect"));
    const { problems } = await validateRule(dir, { offline: true });
    expect(problems).toEqual(["fixtures: valid/outcome.test.ts is valid but has a // expect marker"]);
  });

  it("reports a missed line on every linter", async () => {
    const dir = copyRule("no-call-order-assertion");
    edit(dir, "fixtures/invalid/order.test.ts", (t) => t.replace("const notify = vi.fn();", "const notify = vi.fn(); // expect"));
    const { problems } = await validateRule(dir, { offline: true });
    expect(problems).toEqual([
      "eslint: invalid/order.test.ts: expected a report on line 5, got none",
      "oxlint: invalid/order.test.ts: expected a report on line 5, got none",
    ]);
  });

  it("reports a fix whose output differs from the .fixed file", async () => {
    const dir = copyRule("prefer-stub-env");
    edit(dir, "rule.yml", (t) => t.replace('vi.stubEnv("$K", $V);', 'vi.stubEnv("$K", $V)'));
    const { problems } = await validateRule(dir, { offline: true });
    expect(problems.map((p) => p.split(":\n")[0])).toEqual([
      "eslint: invalid/assign.test.ts: the fixed output does not match its .fixed file",
      "oxlint: invalid/assign.test.ts: the fixed output does not match its .fixed file",
    ]);
  });

  it("turns a check.js that never returns into a rule error", async () => {
    const dir = copyRule("max-comment-lines");
    edit(dir, "check.js", (t) => t.replace("const comments = h.comments();", "while (true) {}"));
    const { problems } = await validateRule(dir, { offline: true });
    expect(problems).toContain(
      "eslint: invalid/long.ts: lintrules rule error in max-comment-lines: check.js ran past its 1000 ms budget",
    );
  });

  it("rejects typeOf on Oxlint before running anything", async () => {
    const dir = copyRule("no-unchecked-cast");
    editJson(dir, (m) => (m.linters = ["eslint", "oxlint"]));
    const { problems } = await validateRule(dir, { offline: true });
    expect(problems).toEqual([
      'linters: a rule that uses typeOf must list only "eslint" (Oxlint has no type information for JS plugins)',
    ]);
  });

  it("requires each library to be imported by an invalid fixture", async () => {
    const dir = copyRule("no-call-order-assertion");
    editJson(dir, (m) => (m.libraries = ["vitest", "jest"]));
    const { problems } = await validateRule(dir, { offline: true });
    expect(problems).toEqual(['libraries: no invalid/ fixture imports "jest", so nothing shows the rule is about it']);
  });

  it("rejects a library npm does not have", async () => {
    const dir = copyRule("no-call-order-assertion");
    editJson(dir, (m) => (m.libraries = ["vitest-nonexistent-lintrules-0x9"]));
    edit(dir, "fixtures/invalid/order.test.ts", (t) => `import "vitest-nonexistent-lintrules-0x9";\n${t}`);
    const { problems } = await validateRule(dir, { offline: false });
    expect(problems).toEqual([
      'libraries: "vitest-nonexistent-lintrules-0x9" does not exist on npm. Write the full name, scope included',
    ]);
  });

  it("rejects a manifest field that is not in the schema", async () => {
    const dir = copyRule("no-em-dash");
    editJson(dir, (m) => (m.severity = "warn"));
    const { problems } = await validateRule(dir, { offline: true });
    expect(problems[0]).toMatch(/^lintrule.json: .*severity/);
  });
});
