import { join } from "node:path";
import { createPlugin } from "./create-plugin.js";

export default createPlugin(process.env.LINTRULES_DIR ?? join(process.cwd(), "lint-rules"));
