const LOOSE = ["any", "unknown"];

function check(matches, h) {
  return matches.filter((m) => {
    const target = m.vars.T && m.vars.T.text;
    if (!target || LOOSE.includes(target) || target === "const") return false;
    const from = h.typeOf(m.vars.X);
    return from !== null && LOOSE.includes(from.text);
  });
}
