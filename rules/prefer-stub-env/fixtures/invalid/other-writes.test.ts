import { afterEach, it } from "vitest";

afterEach(() => {
  delete process.env.REGION; // expect
});

it("defaults the model", () => {
  process.env.MODEL ??= "small"; // expect
  Object.assign(process.env, { A: "1" }); // expect
  const set = () => (process.env.B = "2"); // expect
  process.env = { ...process.env }; // expect
  return set;
});
