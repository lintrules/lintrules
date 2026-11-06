import { z } from "zod";

const kebab = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const semver = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

export const manifestSchema = z.strictObject({
  id: z.string().regex(kebab, "id must be kebab-case"),
  version: z.string().regex(semver, "version must be semver"),
  summary: z.string().min(1).max(140),
  guards: z.string().min(1).max(280),
  languages: z.array(z.enum(["TypeScript", "Tsx", "JavaScript", "Jsx"])).min(1),
  linters: z.array(z.enum(["eslint", "oxlint"])).min(1),
  helpers: z.array(z.enum(["comments", "typeOf", "fileExists", "filePath"])).default([]),
  plugin: z.string().regex(semver, "plugin must be a semver version").optional(),
  fixKind: z.enum(["fix", "suggestion"]).optional(),
  message: z.string().min(1).max(280),
  license: z.string().min(1),
  tags: z.array(z.string().regex(kebab, "tags must be kebab-case")).max(8).default([]),
  libraries: z.array(z.string().min(1)).default([]),
});
