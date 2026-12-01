import { NamingError } from "./errors.mjs";
import { finishBranch, refProblem } from "./refname.mjs";
import { parseTemplate } from "./template.mjs";
import { prepare } from "./tokens.mjs";

const OWN_LINE = /(^|\n)[ \t]*$/u;

function valueOf(state, node) {
  const raw = Object.hasOwn(state.values, node.name) ? state.values[node.name] : undefined;
  return { name: node.name, ...prepare(state.kind, node.name, raw, node.transform) };
}

function dropGroupLine(out, next) {
  if (!OWN_LINE.test(out)) return { out, consume: false };
  const cleared = out.replace(/[ \t]+$/u, "");
  if (next === undefined || (next.type === "text" && /^[ \t]*$/u.test(next.value))) return { out: cleared.replace(/\n$/u, ""), consume: false };
  return { out: cleared, consume: next.type === "text" && /^[ \t]*\n/u.test(next.value) };
}

function evaluate(nodes, state, top) {
  let out = "";
  let consume = false;
  const missing = [];
  nodes.forEach((node, index) => {
    if (node.type === "text") {
      out += consume ? node.value.replace(/^[ \t]*\n/u, "") : node.value;
      consume = false;
      return;
    }
    consume = false;
    if (node.type === "token") {
      const got = valueOf(state, node);
      if (got.text === null) missing.push(got);
      else out += got.text;
      return;
    }
    const inner = evaluate(node.children, state, false);
    if (inner.missing.length === 0) out += inner.text;
    else if (top && state.kind === "body") ({ out, consume } = dropGroupLine(out, nodes[index + 1]));
  });
  return { text: out, missing };
}

const describe = (item) => (item.reason === undefined ? item.name : `${item.name} (${item.reason})`);

export function render(kind, source, values = {}) {
  const nodes = parseTemplate(source, kind);
  const { text, missing } = evaluate(nodes, { kind, values: values ?? {} }, true);
  if (missing.length > 0) throw new NamingError("missing-value", `needs a value for: ${missing.map(describe).join(", ")}`);
  if (kind === "body") return text;
  const finished = kind === "branch" ? finishBranch(text) : text.trim();
  if (finished === "") throw new NamingError("empty-name", `the ${kind} pattern renders no text`);
  const problem = kind === "branch" ? refProblem(finished) : null;
  if (problem !== null) throw new NamingError("invalid-ref", `the branch name ${JSON.stringify(finished)} is not valid: ${problem}`);
  return finished;
}
