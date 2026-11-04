import { Lang } from "@ast-grep/napi";

export const languages = {
  ".ts": { name: "TypeScript", lang: Lang.TypeScript },
  ".mts": { name: "TypeScript", lang: Lang.TypeScript },
  ".cts": { name: "TypeScript", lang: Lang.TypeScript },
  ".tsx": { name: "Tsx", lang: Lang.Tsx },
  ".js": { name: "JavaScript", lang: Lang.JavaScript },
  ".mjs": { name: "JavaScript", lang: Lang.JavaScript },
  ".cjs": { name: "JavaScript", lang: Lang.JavaScript },
  ".jsx": { name: "Jsx", lang: Lang.JavaScript },
} as const;
