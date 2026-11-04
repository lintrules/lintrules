import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { threadId } from "node:worker_threads";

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
const hash = (text: string) => createHash("sha1").update(text).digest("hex");

// One file per (rule, file text) pair, written with a rename, so parallel lint workers never share a write.
export const matchCache = {
  key: hash,
  read(ruleKey: string, text: string): unknown {
    if (!root) return undefined;
    try {
      return JSON.parse(readFileSync(join(root, ruleKey, `${hash(text)}.json`), "utf8"));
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
