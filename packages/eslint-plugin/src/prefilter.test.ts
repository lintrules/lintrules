import { expect, it } from "vitest";
import { prefilterFor } from "./prefilter.js";

it("skips text that lacks a word every match needs", () => {
  const mayMatch = prefilterFor({ kind: "expression_statement", has: { pattern: "process.env.$K = $V" } });
  expect(mayMatch("process.env.A = 1")).toBe(true);
  expect(mayMatch("const env = 1")).toBe(false);
});

it("keeps text when any alternative's words are present", () => {
  const mayMatch = prefilterFor({ any: [{ pattern: "foo($A)" }, { pattern: "bar($A)" }] });
  expect(mayMatch("bar(1)")).toBe(true);
  expect(mayMatch("baz(1)")).toBe(false);
});

it("never skips a rule it cannot derive words from", () => {
  expect(prefilterFor({ kind: "comment" })("anything")).toBe(true);
});
