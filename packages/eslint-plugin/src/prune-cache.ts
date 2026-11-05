import { readdirSync, rmdirSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_AGE_MS = 7 * DAY_MS;
const MAX_BYTES = 100 * 1024 * 1024;
const TARGET_BYTES = 80 * 1024 * 1024;
const MARKER = ".pruned-at";

const entriesOf = (root: string) =>
  readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .flatMap((d) =>
      readdirSync(join(root, d.name)).map((name) => {
        const path = join(root, d.name, name);
        const stat = statSync(path, { throwIfNoEntry: false });
        return { path, size: stat?.size ?? 0, usedAt: stat?.mtimeMs ?? 0 };
      }),
    );

const removeEmptyDirs = (root: string) => {
  for (const d of readdirSync(root, { withFileTypes: true }))
    if (d.isDirectory() && readdirSync(join(root, d.name)).length === 0) rmdirSync(join(root, d.name));
};

// Entries are touched on every hit, so mtime is the last use. Workers may prune at the same time:
// removing a file twice is harmless, and a removed entry only costs one parse.
export const pruneCache = (root: string, now = Date.now()) => {
  const marker = join(root, MARKER);
  const last = statSync(marker, { throwIfNoEntry: false })?.mtimeMs ?? 0;
  if (now - last < DAY_MS) return { pruned: false as const };
  writeFileSync(marker, "");
  utimesSync(marker, now / 1000, now / 1000);

  const entries = entriesOf(root);
  const stale = entries.filter((e) => now - e.usedAt > MAX_AGE_MS);
  const fresh = entries.filter((e) => now - e.usedAt <= MAX_AGE_MS).sort((a, b) => a.usedAt - b.usedAt);
  const evict = [...stale];
  let bytes = fresh.reduce((sum, e) => sum + e.size, 0);
  if (bytes > MAX_BYTES)
    for (const e of fresh) {
      if (bytes <= TARGET_BYTES) break;
      evict.push(e);
      bytes -= e.size;
    }
  for (const e of evict) rmSync(e.path, { force: true });
  removeEmptyDirs(root);
  return { pruned: true as const, removed: evict.length, kept: entries.length - evict.length };
};
