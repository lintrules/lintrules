import { it, vi } from "vitest";

it("reads the region", () => {
  vi.stubEnv("REGION", "us-east-1");
  const region = process.env.REGION;
  const env = { ...process.env, EXTRA: "1" };
  return [region, env];
});
