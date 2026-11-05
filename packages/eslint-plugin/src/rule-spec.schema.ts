import { z } from "zod";

export const ruleSpecSchema = z.strictObject({
  rule: z.record(z.string(), z.unknown()),
  constraints: z.record(z.string(), z.unknown()).optional(),
  utils: z.record(z.string(), z.unknown()).optional(),
  fix: z.string().optional(),
});
