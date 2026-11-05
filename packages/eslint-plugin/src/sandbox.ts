import { getQuickJS, type QuickJSContext } from "quickjs-emscripten";
import { ok } from "./result.js";
import { err } from "./err.js";

const QuickJS = await getQuickJS();

const CPU_BUDGET_MS = 1000;
const MEMORY_LIMIT_BYTES = 64 * 1024 * 1024;

type HostHelper = (...args: unknown[]) => unknown;

const messageOf = (ctx: QuickJSContext, handle: Parameters<QuickJSContext["dump"]>[0], fallback: string) => {
  const e = ctx.dump(handle) as { message?: string } | string;
  handle.dispose();
  return typeof e === "object" ? (e.message ?? fallback) : String(e);
};

// check.js runs in QuickJS with no I/O. Host helpers are the only way out, and their time is not
// charged to the rule's CPU budget. Each file gets a fresh context, so no state carries between files.
export const createSandbox = (source: string, helpers: Record<string, HostHelper>) => {
  const runtime = QuickJS.newRuntime();
  runtime.setMemoryLimit(MEMORY_LIMIT_BYTES);
  const budget = { start: 0, inHelpers: 0 };
  runtime.setInterruptHandler(() => performance.now() - budget.start - budget.inHelpers > CPU_BUDGET_MS);

  const shims = Object.keys(helpers)
    .map((n) => `${n}: (...a) => JSON.parse(__host_${n}(...a.map((x) => JSON.stringify(x === undefined ? null : x))))`)
    .join(",");
  const program = `delete globalThis.Date; Math.random = undefined;
${source}
;if (typeof check !== "function") throw new Error("check.js must define function check(matches, h)");
const __h = Object.freeze({${shims}});
globalThis.__run = (s) => {
  const input = JSON.parse(s);
  const picked = check(input, __h);
  if (!Array.isArray(picked)) throw new Error("check() must return an array of the matches it keeps");
  return JSON.stringify(picked.map((item) => {
    const narrowed = item !== null && typeof item === "object" && "match" in item;
    const m = narrowed ? item.match : item;
    const i = input.indexOf(m);
    if (i < 0) throw new Error("check() must return matches it was given, not copies");
    if (!narrowed) return { i };
    const at = item.at;
    const valid = Array.isArray(at) && at.length === 2 && at.every(Number.isInteger) && 0 <= at[0] && at[0] <= at[1] && at[1] <= m.text.length;
    if (!valid) throw new Error("{ match, at } needs at: [start, end] inside match.text");
    return { i, at };
  }));
};`;

  const load = () => {
    const ctx = runtime.newContext();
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
    budget.start = performance.now();
    budget.inHelpers = 0;
    const loaded = ctx.evalCode(program, "check.js");
    if (loaded.error) {
      const message = messageOf(ctx, loaded.error, "check.js failed to load");
      ctx.dispose();
      return err(message);
    }
    loaded.value.dispose();
    return ok(ctx);
  };

  const probe = load();
  if (!probe.ok) return probe;
  probe.value.dispose();

  return ok((matches: unknown[]) => {
    const loaded = load();
    if (!loaded.ok) return loaded;
    const ctx = loaded.value;
    try {
      budget.start = performance.now();
      budget.inHelpers = 0;
      const run = ctx.getProp(ctx.global, "__run");
      const arg = ctx.newString(JSON.stringify(matches));
      const result = ctx.callFunction(run, ctx.undefined, arg);
      arg.dispose();
      run.dispose();
      if (result.error) {
        const message = messageOf(ctx, result.error, "check.js failed");
        return err(message === "interrupted" ? `check.js ran past its ${CPU_BUDGET_MS} ms budget` : message);
      }
      const picked = JSON.parse(ctx.getString(result.value)) as { i: number; at?: [number, number] }[];
      result.value.dispose();
      return ok(picked);
    } finally {
      ctx.dispose();
    }
  });
};
