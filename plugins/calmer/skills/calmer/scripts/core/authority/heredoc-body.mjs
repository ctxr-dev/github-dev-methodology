function endsInContinuation(line) {
  let slashes = 0;
  while (slashes < line.length && line[line.length - 1 - slashes] === "\\") slashes += 1;
  return slashes % 2 === 1;
}

function readLogicalLine(text, from, joins) {
  let at = from;
  let line = "";
  let stop = from;
  for (;;) {
    const newline = text.indexOf("\n", at);
    const physical = text.slice(at, newline < 0 ? text.length : newline);
    stop = newline < 0 ? text.length : newline;
    at = newline < 0 ? text.length + 1 : newline + 1;
    if (joins && newline >= 0 && endsInContinuation(physical)) line += physical.slice(0, -1);
    else return { line: line + physical, stop, next: at };
  }
}

export function readBody(text, from, doc) {
  const lines = [];
  let at = from;
  while (at <= text.length) {
    const read = readLogicalLine(text, at, !doc.quoted);
    const compare = doc.strip ? read.line.replace(/^\t+/, "") : read.line;
    if (compare === doc.delimiter) return { lines, found: true, bodyEnd: at, end: read.stop, next: read.next };
    lines.push(read.line);
    at = read.next;
  }
  return { lines, found: false, bodyEnd: text.length, end: text.length, next: at };
}

export function blankBodies(blanked, heredocs) {
  const chars = [...blanked];
  for (const heredoc of heredocs) {
    for (let at = Math.max(heredoc.from - 1, 0); at < heredoc.end && at < chars.length; at += 1) chars[at] = " ";
  }
  return chars.join("");
}

export function bodyForms(heredocs) {
  const forms = new Set();
  for (const heredoc of heredocs) for (const sub of heredoc.subs) forms.add(sub.kind === "`" ? "`" : "$(");
  return [...forms];
}
