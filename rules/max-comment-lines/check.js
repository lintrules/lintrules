const MAX_LINES = 3;

function check(matches, h) {
  const comments = h.comments();
  const blocks = [];
  for (const c of comments) {
    const prev = blocks[blocks.length - 1];
    const joins = prev && c.kind === "line" && prev.kind === "line" && prev.ownLine && c.ownLine && prev.endLine === c.startLine - 1;
    if (joins) prev.endLine = c.endLine;
    else blocks.push({ kind: c.kind, ownLine: c.ownLine, startLine: c.startLine, startCol: c.startCol, endLine: c.endLine });
  }
  const tooLong = blocks.filter((b) => b.endLine - b.startLine + 1 > MAX_LINES);
  return matches.filter((m) => tooLong.some((b) => b.startLine === m.startLine && b.startCol === m.startCol));
}
