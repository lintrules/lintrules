import { describe, expect, it } from "vitest";
import { createSandbox } from "./sandbox.js";

const matches = [{ startLine: 1 }, { startLine: 2 }];
const run = (source: string, helpers = {}) => {
  const sandbox = createSandbox(source, helpers);
  if (!sandbox.ok) return sandbox;
  return sandbox.value(matches);
};

describe("createSandbox", () => {
  it("keeps the matches check() returns", () => {
    expect(run("function check(m) { return m.filter((x) => x.startLine === 2); }")).toEqual({ ok: true, value: [{ i: 1 }] });
  });

  it("stops a check that allocates without bound, and the next file still runs", () => {
    const sandbox = createSandbox(
      "function check(m) { if (m[0].boom) { const a = []; for (;;) a.push({ i: a.length }); } return m; }",
      {},
    );
    if (!sandbox.ok) throw new Error(sandbox.error);
    // Whichever limit trips first, memory or the CPU budget, stops it.
    const stopped = sandbox.value([{ boom: true }]);
    expect(stopped.ok).toBe(false);
    expect(["out of memory", "check.js ran past its 1000 ms budget"]).toContain(!stopped.ok && stopped.error);
    expect(sandbox.value([{ boom: false }])).toEqual({ ok: true, value: [{ i: 0 }] });
  });

  it("narrows a report to a span inside its match", () => {
    const sandbox = createSandbox("function check(m) { return [{ match: m[0], at: [1, 2] }]; }", {});
    if (!sandbox.ok) throw new Error(sandbox.error);
    expect(sandbox.value([{ text: "abc" }])).toEqual({ ok: true, value: [{ i: 0, at: [1, 2] }] });
  });

  it("rejects a span outside the match", () => {
    const sandbox = createSandbox("function check(m) { return [{ match: m[0], at: [0, 9] }]; }", {});
    if (!sandbox.ok) throw new Error(sandbox.error);
    expect(sandbox.value([{ text: "abc" }])).toEqual({ ok: false, error: "{ match, at } needs at: [start, end] inside match.text" });
  });

  it("stops an infinite loop", () => {
    const result = run("function check(m) { for (;;) {} }");
    expect(result).toEqual({ ok: false, error: "check.js ran past its 1000 ms budget" });
  });

  it("has no I/O, clock, or randomness", () => {
    const probe =
      "function check(m) { return [typeof require, typeof process, typeof fetch, typeof Date, typeof Math.random, typeof setTimeout, typeof std, typeof os].every((t) => t === 'undefined') ? m : []; }";
    expect(run(probe)).toEqual({ ok: true, value: [{ i: 0 }, { i: 1 }] });
  });

  it("rejects a check that returns copies instead of the matches it was given", () => {
    expect(run("function check(m) { return m.map((x) => ({ ...x })); }")).toEqual({
      ok: false,
      error: "check() must return matches it was given, not copies",
    });
  });

  it("rejects a check that returns something other than an array", () => {
    expect(run("function check(m) { return 'x'.repeat(1e7); }")).toEqual({
      ok: false,
      error: "check() must return an array of the matches it keeps",
    });
  });

  it("turns a helper that throws into a check error", () => {
    const helpers = { comments: () => { throw new Error("boom"); } };
    expect(run("function check(m, h) { h.comments(); return m; }", helpers)).toEqual({ ok: false, error: "boom" });
  });

  it("does not let one file's state change another file's result", () => {
    const sandbox = createSandbox("let seen = 0; function check(m) { seen += 1; return seen === 1 ? m : []; }", {});
    if (!sandbox.ok) throw new Error(sandbox.error);
    expect(sandbox.value(matches)).toEqual(sandbox.value(matches));
  });

  it("does not let check.js reach host objects through a helper result", () => {
    const helpers = { comments: () => [{ text: "x" }] };
    const probe = "function check(m, h) { const c = h.comments(); return c[0].constructor.constructor('return typeof process')() === 'undefined' ? m : []; }";
    expect(run(probe, helpers)).toEqual({ ok: true, value: [{ i: 0 }, { i: 1 }] });
  });
});
