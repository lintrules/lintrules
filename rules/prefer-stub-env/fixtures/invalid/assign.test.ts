import { it, vi } from "vitest";

it("reads the region", () => {
  process.env.REGION = "us-east-1"; // expect
  process.env.DEBUG = String(true); // expect
  vi.stubEnv("OK", "1");
});
