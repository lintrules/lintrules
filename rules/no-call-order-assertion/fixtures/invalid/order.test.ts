import { expect, it, vi } from "vitest";

it("saves before notifying", () => {
  const save = vi.fn();
  const notify = vi.fn();
  expect(save.mock.invocationCallOrder[0]).toBeLessThan( // expect
    notify.mock.invocationCallOrder[0]!, // expect
  );
});
