import type { Rule } from "eslint";
import { ruleErrors } from "./rule-errors.js";

export const ruleErrorRule: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: { description: "Reports a lintrules rule that failed to load or run on this file." },
    schema: [],
  },
  create(context) {
    ruleErrors.watch(context.filename);
    return {
      "Program:exit"() {
        for (const message of ruleErrors.take(context.filename)) context.report({ loc: { line: 1, column: 0 }, message });
      },
    };
  },
};
