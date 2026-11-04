function check(matches, h) {
  const comments = h.comments();
  const explained = (m) =>
    comments.some((c) => c.endLine === m.startLine - 1 || (c.startLine >= m.startLine && c.startLine <= m.endLine));
  return matches.filter((m) => !explained(m));
}
