import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

export const pluginVersion = (JSON.parse(readFileSync(require.resolve("eslint-plugin-lintrules/package.json"), "utf8")) as { version: string }).version;
