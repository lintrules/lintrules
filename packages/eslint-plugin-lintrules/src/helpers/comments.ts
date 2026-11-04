import type { Rule } from "eslint";

export const comments = (context: Rule.RuleContext) => () => {
  const source = context.sourceCode;
  return source.getAllComments().map((c) => {
    const loc = c.loc!;
    return {
      kind: c.type === "Line" ? "line" : "block",
      text: c.value,
      startLine: loc.start.line,
      startCol: loc.start.column,
      endLine: loc.end.line,
      endCol: loc.end.column,
      ownLine: (source.lines[loc.start.line - 1] ?? "").slice(0, loc.start.column).trim() === "",
    };
  });
};
