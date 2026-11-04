import { afterEach, it } from "vitest";

afterEach(() => {
  delete process.env.REGION;
});

it("defaults the model", () => {
  process.env.MODEL ??= "small";
  Object.assign(process.env, { A: "1" });
  const set = () => (process.env.B = "2");
  process.env = { ...process.env };
  return set;
});
