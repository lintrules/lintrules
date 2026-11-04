import { defineConfig } from "vitest/config";

export default defineConfig({ test: { env: { LINTRULES_CACHE: "0" } } });
