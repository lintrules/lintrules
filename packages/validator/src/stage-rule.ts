import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, sep } from "node:path";
import type { readFixtures } from "./read-fixtures.js";

type Fixtures = ReturnType<typeof readFixtures>;

const TSCONFIG = {
  compilerOptions: { strict: true, jsx: "preserve", allowJs: true, noEmit: true, skipLibCheck: true, types: [] },
  include: ["fixtures/**/*"],
};

// The linters run on a copy: markers stripped, the rule alone in its rules folder, a tsconfig for typed rules.
export const stageRule = (ruleDir: string, id: string, fixtures: Fixtures) => {
  const root = mkdtempSync(join(tmpdir(), `lintrules-${id}-`));
  cpSync(ruleDir, join(root, "rules", id), { recursive: true, filter: (src) => relative(ruleDir, src).split(sep)[0] !== "fixtures" });
  for (const f of [...fixtures.valid, ...fixtures.invalid]) {
    const path = join(root, "fixtures", f.path);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, f.source);
  }
  writeFileSync(join(root, "tsconfig.json"), JSON.stringify(TSCONFIG, null, 2));
  return root;
};
