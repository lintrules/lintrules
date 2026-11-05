type Requirement = { lit: string } | { and: Requirement[] } | { or: Requirement[] };

const PATTERN_WORD = /(?<![$\w])[A-Za-z_]\w*/g;
const literalOf = (regex: string) => /^\^?([A-Za-z_]\w*)\$?$/.exec(regex)?.[1] ?? null;

const requirementOf = (rule: unknown): Requirement | null => {
  if (!rule || typeof rule !== "object") return null;
  const r = rule as Record<string, unknown>;
  const parts: Requirement[] = [];
  if (typeof r.pattern === "string") parts.push(...[...r.pattern.matchAll(PATTERN_WORD)].map((m) => ({ lit: m[0] })));
  const literal = typeof r.regex === "string" ? literalOf(r.regex) : null;
  if (literal) parts.push({ lit: literal });
  for (const key of ["has", "inside", "follows", "precedes"]) {
    const sub = requirementOf(r[key]);
    if (sub) parts.push(sub);
  }
  if (Array.isArray(r.all)) parts.push(...r.all.map(requirementOf).filter((x) => x !== null));
  if (Array.isArray(r.any)) {
    const alternatives = r.any.map(requirementOf);
    if (alternatives.every((x) => x !== null)) parts.push({ or: alternatives });
  }
  const [first] = parts;
  if (!first) return null;
  return parts.length === 1 ? first : { and: parts };
};

const satisfies = (req: Requirement, text: string): boolean =>
  "lit" in req
    ? text.includes(req.lit)
    : "and" in req
      ? req.and.every((x) => satisfies(x, text))
      : req.or.some((x) => satisfies(x, text));

// Words every match must contain. A file without them cannot match, so it is never parsed.
export const prefilterFor = (rule: unknown) => {
  const req = requirementOf(rule);
  return (text: string) => req === null || satisfies(req, text);
};
