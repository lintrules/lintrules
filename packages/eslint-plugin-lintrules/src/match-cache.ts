import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { threadId } from "node:worker_threads";
import { pruneCache } from "./prune-cache.js";

const findCacheRoot = (from: string): string | null => {
  const setting = process.env.LINTRULES_CACHE;
  if (setting === "0") return null;
  if (setting) return setting;
  const nodeModules = join(from, "node_modules");
  if (existsSync(nodeModules)) return join(nodeModules, ".cache", "lintrules");
  const parent = dirname(from);
  return parent === from ? null : findCacheRoot(parent);
};

const root = findCacheRoot(process.cwd());
if (root) {
  try {
    mkdirSync(root, { recursive: true });
    pruneCache(root);
  } catch {
    // Pruning is housekeeping; a failure here must not stop the lint run.
  }
}
const hash = (text: string) => createHash("sha1").update(text).digest("hex");

// One file per (rule, file text) pair, written with a rename, so parallel lint workers never share a write.
export const matchCache = {
  key: hash,
  read(ruleKey: string, text: string): unknown {
    if (!root) return undefined;
    try {
      const path = join(root, ruleKey, `${hash(text)}.json`);
      const value: unknown = JSON.parse(readFileSync(path, "utf8"));
      const now = Date.now() / 1000;
      utimesSync(path, now, now);
      return value;
    } catch {
      return undefined;
    }
  },
  write(ruleKey: string, text: string, value: unknown) {
    if (!root) return;
    try {
      const dir = join(root, ruleKey);
      mkdirSync(dir, { recursive: true });
      const path = join(dir, `${hash(text)}.json`);
      const tmp = `${path}.${process.pid}.${threadId}.tmp`;
      writeFileSync(tmp, JSON.stringify(value));
      renameSync(tmp, path);
    } catch {
      // The cache is an optimization; a failed write only costs the next run a parse.
    }
  },
};
