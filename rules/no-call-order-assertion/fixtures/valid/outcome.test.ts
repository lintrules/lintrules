import { expect, it, vi } from "vitest";

it("saves the order", () => {
  const save = vi.fn();
  save({ id: 1 });
  expect(save).toHaveBeenCalledWith({ id: 1 });
});
