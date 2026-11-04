import { existsSync, mkdirSync, mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { pruneCache } from "./prune-cache.js";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 10, 3);

const cacheWith = (entries: { name: string; ageDays: number; bytes?: number }[]) => {
  const root = mkdtempSync(join(tmpdir(), "lintrules-prune-"));
  for (const e of entries) {
    const path = join(root, e.name);
    mkdirSync(join(path, ".."), { recursive: true });
    writeFileSync(path, "x".repeat(e.bytes ?? 10));
    const t = (NOW - e.ageDays * DAY) / 1000;
    utimesSync(path, t, t);
  }
  return root;
};

it("removes entries unused for more than 7 days and keeps recent ones", () => {
  const root = cacheWith([
    { name: "rule-a/old.json", ageDays: 8 },
    { name: "rule-a/recent.json", ageDays: 1 },
    { name: "rule-b/old.json", ageDays: 30 },
  ]);
  expect(pruneCache(root, NOW)).toEqual({ pruned: true, removed: 2, kept: 1 });
  expect(existsSync(join(root, "rule-a/recent.json"))).toBe(true);
  expect(existsSync(join(root, "rule-b"))).toBe(false);
});

it("evicts the least recently used entries once the cache passes 100 MB", () => {
  const mb = 1024 * 1024;
  const root = cacheWith([
    { name: "r/oldest.json", ageDays: 3, bytes: 40 * mb },
    { name: "r/middle.json", ageDays: 2, bytes: 40 * mb },
    { name: "r/newest.json", ageDays: 1, bytes: 40 * mb },
  ]);
  expect(pruneCache(root, NOW)).toEqual({ pruned: true, removed: 1, kept: 2 });
  expect(existsSync(join(root, "r/oldest.json"))).toBe(false);
  expect(existsSync(join(root, "r/middle.json"))).toBe(true);
});

it("prunes at most once a day", () => {
  const root = cacheWith([{ name: "r/old.json", ageDays: 8 }]);
  expect(pruneCache(root, NOW).pruned).toBe(true);
  writeFileSync(join(root, "r-new.json"), "");
  expect(pruneCache(root, NOW + DAY / 2)).toEqual({ pruned: false });
  expect(pruneCache(root, NOW + DAY + 1).pruned).toBe(true);
});
