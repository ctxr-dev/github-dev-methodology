import { escapeLiteral, expandBraces, hasWildcard, splitComponents } from "./path-glob.mjs";
import { atomize, charOf, pieceRanges, plainAtoms } from "./protected-atoms.mjs";

const ESCAPED = /[*?[\\{},]/;
const literals = (text) => [...text].map((c) => ({ t: "lit", c, q: true }));
const render = (atoms) => atoms.map((atom) => (atom.t === "lit" && ESCAPED.test(atom.c) ? `\\${atom.c}` : atom.c)).join("");
const unescape = (text) => text.replace(/\\(.)/gs, "$1");
const live = (part) => hasWildcard(part.replace(/\\./gs, ""));
const present = (value) => typeof value === "string" && value !== "";

function expandTilde(atoms, env) {
  const first = atoms[0];
  if (first === undefined || first.t !== "lit" || first.c !== "~" || first.q) return { atoms };
  let end = 1;
  while (end < atoms.length && charOf(atoms[end]) !== "/") end += 1;
  const prefix = atoms.slice(1, end);
  if (prefix.some((atom) => atom.t !== "lit" || atom.q)) return { why: "tilde" };
  const name = prefix.map((atom) => atom.c).join("");
  let home = null;
  if (name === "") home = env.account;
  else if (name === "+") home = env.cwd;
  else if (name !== "-") home = env.homeOf?.(name) ?? null;
  return present(home) ? { atoms: [...literals(home), ...atoms.slice(end)] } : { why: "tilde" };
}

function substitute(atoms, env) {
  const out = [];
  for (const atom of atoms) {
    if (atom.t === "dyn") return { why: "substitution" };
    if (atom.t !== "var") {
      out.push(atom);
      continue;
    }
    const value = atom.name === "HOME" ? env.account : atom.name === "CALMER_HOME" ? env.calmerHome : null;
    if (!present(value)) return { why: "variable" };
    out.push(...literals(value));
  }
  return { atoms: out };
}

function components(alternative, env) {
  const parts = splitComponents(alternative);
  const wild = parts.findIndex(live);
  if (wild < 0) return { components: env.physical(parts.map(unescape)), pattern: false };
  const tail = parts.slice(wild).filter((part) => part !== ".");
  if (tail.includes("..")) return null;
  return { components: [...env.physical(parts.slice(0, wild).map(unescape)), ...tail], pattern: true };
}

function expand(atoms, env) {
  const tilded = expandTilde(atoms, env);
  if (tilded.why !== undefined) return { why: tilded.why };
  const replaced = substitute(tilded.atoms, env);
  if (replaced.why !== undefined) return { why: replaced.why };
  const text = render(replaced.atoms);
  if (text === "") return null;
  if (!text.startsWith("/") && !present(env.cwd)) return { why: "relative" };
  const absolute = text.startsWith("/") ? text : `${escapeLiteral(env.cwd)}/${text}`;
  const expanded = expandBraces(absolute);
  if (expanded === null) return { why: "braces" };
  const found = expanded.map((alternative) => components(alternative, env));
  return found.includes(null) ? { why: "dotdot" } : { alternatives: found };
}

export function resolveTargets(source, env, { whole = false } = {}) {
  const atoms = source.plain === true ? plainAtoms(source.raw) : atomize(source.raw);
  const seen = new Set();
  const targets = [];
  for (const [start, end] of whole ? [[0, atoms.length]] : pieceRanges(atoms)) {
    if (!whole && start === 0 && end === atoms.length && source.plain !== true && charOf(atoms[0]) === "-") continue;
    const found = expand(atoms.slice(start, end), env);
    if (found === null) continue;
    const key = found.why ?? JSON.stringify(found.alternatives);
    if (seen.has(key)) continue;
    seen.add(key);
    targets.push(found.why === undefined ? { word: source, kind: "path", alternatives: found.alternatives } : { word: source, kind: "unresolved", why: found.why });
  }
  return targets;
}
