import { it, vi } from "vitest";

it("reads the region", () => {
  vi.stubEnv("REGION", "us-east-1");
  vi.stubEnv("DEBUG", String(true));
  vi.stubEnv("OK", "1");
});
