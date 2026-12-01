import { decodeAnsi, matchClose, skipAnsi, skipBacktick, skipSingle } from "./scan.mjs";

const NAME = /^[A-Za-z_][A-Za-z0-9_]*/;
const NAME_ONLY = /^[A-Za-z_][A-Za-z0-9_]*$/;
const SPECIAL = /^[@*#?!$0-9-]$/;
const CLUSTER_LETTER = /^[A-Za-z0-9]$/;
export const MAX_PIECES = 64;

const lit = (c, q) => ({ t: "lit", c, q });
const dyn = () => ({ t: "dyn" });

export const charOf = (atom) => (atom !== undefined && (atom.t === "lit" || atom.t === "glob" || atom.t === "pat") ? atom.c : null);

function readDollar(raw, at, atoms, quoted) {
  const next = raw[at + 1];
  if (next === "(") {
    const end = matchClose(raw, at + 2, "(", ")");
    atoms.push(dyn());
    return (end < 0 ? raw.length : end) + 1;
  }
  if (next === "{") {
    const end = matchClose(raw, at + 2, "{", "}");
    const stop = end < 0 ? raw.length : end;
    const name = raw.slice(at + 2, stop);
    atoms.push(NAME_ONLY.test(name) ? { t: "var", name } : dyn());
    return stop + 1;
  }
  const named = NAME.exec(raw.slice(at + 1));
  if (named !== null) {
    atoms.push({ t: "var", name: named[0] });
    return at + 1 + named[0].length;
  }
  if (next !== undefined && SPECIAL.test(next)) {
    atoms.push(dyn());
    return at + 2;
  }
  atoms.push(lit("$", quoted));
  return at + 1;
}

function readDouble(raw, at, atoms) {
  let i = at + 1;
  while (i < raw.length && raw[i] !== '"') {
    const c = raw[i];
    if (c === "\\" && i + 1 < raw.length) {
      const next = raw[i + 1];
      if ('"\\$`'.includes(next)) atoms.push(lit(next, true));
      else if (next !== "\n") atoms.push(lit("\\", true), lit(next, true));
      i += 2;
    } else if (c === "$") i = readDollar(raw, i, atoms, true);
    else if (c === "`") {
      atoms.push(dyn());
      i = skipBacktick(raw, i) + 1;
    } else {
      atoms.push(lit(c, true));
      i += 1;
    }
  }
  return i + 1;
}

function readUnquoted(raw, i, atoms) {
  const c = raw[i];
  if (c === "\\") {
    if (raw[i + 1] !== "\n") atoms.push(lit(raw[i + 1] ?? "\\", true));
    return i + 2;
  }
  if (c === "'") {
    const end = skipSingle(raw, i);
    for (const char of raw.slice(i + 1, end)) atoms.push(lit(char, true));
    return end + 1;
  }
  if (c === '"') return readDouble(raw, i, atoms);
  if (c === "$" && raw[i + 1] === "'") {
    const end = skipAnsi(raw, i + 1);
    for (const char of decodeAnsi(raw.slice(i + 2, end))) atoms.push(lit(char, true));
    return end + 1;
  }
  if (c === "$" && raw[i + 1] === '"') return readDouble(raw, i + 1, atoms);
  if (c === "$") return readDollar(raw, i, atoms, false);
  if (c === "`") {
    atoms.push(dyn());
    return skipBacktick(raw, i) + 1;
  }
  if (c === "*" || c === "?" || c === "[") atoms.push({ t: "glob", c });
  else if (c === "{" || c === "}" || c === ",") atoms.push({ t: "pat", c });
  else atoms.push(lit(c, false));
  return i + 1;
}

export function atomize(raw) {
  if (raw.startsWith("<(") || raw.startsWith(">(")) return [dyn()];
  const atoms = [];
  let i = 0;
  while (i < raw.length) i = readUnquoted(raw, i, atoms);
  return atoms;
}

export function plainAtoms(text) {
  const atoms = [];
  let i = 0;
  while (i < text.length) {
    if (text[i] === "$") i = readDollar(text, i, atoms, true);
    else {
      atoms.push(lit(text[i], true));
      i += 1;
    }
  }
  if (charOf(atoms[0]) === "~") atoms[0] = lit("~", false);
  return atoms;
}

export function pieceRanges(atoms, limit = MAX_PIECES) {
  const seen = new Set([`0:${atoms.length}`]);
  const queue = [[0, atoms.length]];
  const ranges = [];
  const add = (start, end) => {
    const key = `${start}:${end}`;
    if (end <= start || seen.has(key) || seen.size >= limit) return;
    seen.add(key);
    queue.push([start, end]);
  };
  while (queue.length > 0) {
    const [start, end] = queue.shift();
    ranges.push([start, end]);
    let part = start;
    let depth = 0;
    for (let k = start; k < end; k += 1) {
      const char = charOf(atoms[k]);
      if (atoms[k].t === "pat" && char === "{") depth += 1;
      else if (atoms[k].t === "pat" && char === "}") depth = Math.max(0, depth - 1);
      if (char === "=") add(k + 1, end);
      if ((char === ":" || char === ",") && depth === 0) {
        add(part, k);
        part = k + 1;
      }
    }
    if (part > start) add(part, end);
    if (charOf(atoms[start]) === "-" && start + 1 < end && charOf(atoms[start + 1]) !== "-") {
      add(start + 1, end);
      for (let k = start + 1; k < end && CLUSTER_LETTER.test(charOf(atoms[k]) ?? ""); k += 1) add(k + 1, end);
    }
  }
  return ranges;
}
