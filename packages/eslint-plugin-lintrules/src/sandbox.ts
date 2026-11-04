import { getQuickJS } from "quickjs-emscripten";
import { ok } from "./result.js";
import { err } from "./err.js";

const QuickJS = await getQuickJS();

const CPU_BUDGET_MS = 1000;
const MEMORY_LIMIT_BYTES = 64 * 1024 * 1024;

type HostHelper = (...args: unknown[]) => unknown;

// check.js runs in QuickJS with no I/O. Host helpers are the only way out, and their time is not
// charged to the rule's CPU budget.
export const createSandbox = (source: string, helpers: Record<string, HostHelper>) => {
  const runtime = QuickJS.newRuntime();
  runtime.setMemoryLimit(MEMORY_LIMIT_BYTES);
  const ctx = runtime.newContext();
  const budget = { start: 0, inHelpers: 0 };

  for (const [name, helper] of Object.entries(helpers)) {
    const fn = ctx.newFunction(`__host_${name}`, (...handles) => {
      const t0 = performance.now();
      try {
        const args = handles.map((h) => JSON.parse(ctx.getString(h)) as unknown);
        return ctx.newString(JSON.stringify(helper(...args) ?? null));
      } catch (e) {
        return { error: ctx.newError((e as Error).message) };
      } finally {
        budget.inHelpers += performance.now() - t0;
      }
    });
    ctx.setProp(ctx.global, `__host_${name}`, fn);
    fn.dispose();
  }

  const shims = Object.keys(helpers)
    .map((n) => `${n}: (...a) => JSON.parse(__host_${n}(...a.map((x) => JSON.stringify(x === undefined ? null : x))))`)
    .join(",");
  const prelude = `delete globalThis.Date; Math.random = undefined;`;
  const runner = `
const __h = Object.freeze({${shims}});
globalThis.__run = (s) => {
  const input = JSON.parse(s);
  const picked = check(input, __h);
  if (!Array.isArray(picked)) throw new Error("check() must return an array of the matches it keeps");
  return JSON.stringify(picked.map((m) => {
    const i = input.indexOf(m);
    if (i < 0) throw new Error("check() must return matches it was given, not copies");
    return i;
  }));
};`;
  const loaded = ctx.evalCode(`${prelude}\n${source}\n;if (typeof check !== "function") throw new Error("check.js must define function check(matches, h)");\n${runner}`, "check.js");
  if (loaded.error) {
    const e = ctx.dump(loaded.error) as { message?: string } | string;
    loaded.error.dispose();
    return err(typeof e === "object" ? (e.message ?? "check.js failed to load") : String(e));
  }
  loaded.value.dispose();
  const run = ctx.getProp(ctx.global, "__run");

  return ok((matches: unknown[]) => {
    budget.start = performance.now();
    budget.inHelpers = 0;
    runtime.setInterruptHandler(() => performance.now() - budget.start - budget.inHelpers > CPU_BUDGET_MS);
    const arg = ctx.newString(JSON.stringify(matches));
    const result = ctx.callFunction(run, ctx.undefined, arg);
    arg.dispose();
    if (result.error) {
      const e = ctx.dump(result.error) as { message?: string } | string;
      result.error.dispose();
      const message = typeof e === "object" ? (e.message ?? "check.js failed") : String(e);
      return err(message === "interrupted" ? `check.js ran past its ${CPU_BUDGET_MS} ms budget` : message);
    }
    const picked = JSON.parse(ctx.getString(result.value)) as number[];
    result.value.dispose();
    return ok(picked);
  });
};
