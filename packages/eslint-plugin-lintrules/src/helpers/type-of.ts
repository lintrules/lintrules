import type { Rule } from "eslint";
import type * as ts from "typescript";

type Services = { program?: ts.Program };

const findNode = (sf: ts.SourceFile, start: number, end: number) => {
  const visit = (n: ts.Node): ts.Node | null => {
    if (n.getStart(sf) > start || n.getEnd() < end) return null;
    for (const child of n.getChildren(sf)) {
      const hit = visit(child);
      if (hit) return hit;
    }
    return n.getStart(sf) === start && n.getEnd() === end ? n : null;
  };
  return visit(sf);
};

export const typeOf = (context: Rule.RuleContext) => (target: unknown, opts: unknown) => {
  const program = (context.sourceCode.parserServices as Services | undefined)?.program;
  if (!program) throw new Error("typeOf needs ESLint with typed linting (parserOptions.projectService)");
  const span = target as { start?: unknown; end?: unknown } | null;
  if (typeof span?.start !== "number" || typeof span.end !== "number") throw new Error("typeOf(target) needs a match or a var");
  const sf = program.getSourceFile(context.filename);
  const node = sf && findNode(sf, span.start, span.end);
  if (!node) return null;
  const checker = program.getTypeChecker();
  const raw = checker.getTypeAtLocation(node);
  const type = (opts as { awaited?: boolean } | null)?.awaited ? (checker.getAwaitedType(raw) ?? raw) : raw;
  const parts = type.isUnion() ? type.types : [type];
  return {
    text: checker.typeToString(type),
    parts: parts.map((p) => ({ text: checker.typeToString(p), properties: p.getProperties().map((s) => s.name) })),
  };
};
