export const BRANCH_PREFIX = "refs/heads/";
export const PIN_PREFIX = "refs/calmer/pruned/";

const NONE = Object.freeze({ stdin: false, allBranches: false, writes: Object.freeze([]) });
const HEAD = "HEAD";

const any = (options, names, letters = []) => options.some((option) => names.some((name) => option.names.includes(name)) || letters.includes(option.letter));
const textOf = (word) => (word === undefined || word.unreadable ? null : word.value);
const branchRef = (name) => (name.startsWith("refs/") ? name : `${BRANCH_PREFIX}${name}`);
const branchTarget = (word) => {
  const name = textOf(word);
  return name === null ? null : branchRef(name);
};
const write = (ref, value, deleted = false) => ({ ref, value, deleted });
const only = (writes) => ({ ...NONE, writes });

function overwrite(operands) {
  if (operands.length === 0) return [];
  const source = operands.length > 1 ? textOf(operands[0]) : HEAD;
  return [write(branchTarget(operands.at(-1)), source)];
}

function branchWrites({ options, operands }) {
  const force = any(options, ["force"], ["D", "M", "C"]);
  const deleteMerged = options.some((option) => option.names.includes("delete-merged") && !option.names.includes("delete"));
  if (deleteMerged && !any(options, ["dry-run"])) return { ...NONE, allBranches: true };
  if (any(options, ["delete"], ["D"])) {
    const local = !any(options, ["remotes"]);
    return only(force && local ? operands.map((word) => write(branchTarget(word), null, true)) : []);
  }
  if (any(options, ["move", "copy"], ["M", "C"])) return only(force ? overwrite(operands) : []);
  if (force && operands.length > 0) return only([write(branchTarget(operands[0]), textOf(operands[1]) ?? HEAD)]);
  return NONE;
}

function refWrite({ options, operands }, deleteOption) {
  if (operands.length === 0) return NONE;
  if (any(options, deleteOption.names, deleteOption.letters)) return only([write(textOf(operands[0]), null, true)]);
  return operands.length > 1 ? only([write(textOf(operands[0]), textOf(operands[1]))]) : NONE;
}

const updateRefWrites = (command) => (any(command.options, ["stdin"]) ? { ...NONE, stdin: true } : refWrite(command, { names: [], letters: ["d"] }));
const symbolicRefWrites = (command) => refWrite(command, { names: ["delete"], letters: ["d"] });

function refspecOf(word) {
  const text = textOf(word);
  if (text === null) return { unknown: true };
  const forced = text.startsWith("+");
  const body = forced ? text.slice(1) : text;
  const colon = body.indexOf(":");
  return colon < 0 ? null : { unknown: false, forced, source: body.slice(0, colon), destination: branchRef(body.slice(colon + 1)) };
}

function pushWrites({ options, operands }) {
  if (operands.length < 2 || operands[0].value !== ".") return NONE;
  const specs = operands.slice(1);
  if (any(options, ["delete"])) return only(specs.map((word) => write(branchTarget(word), null, true)));
  const writes = [];
  for (const word of specs) {
    const spec = refspecOf(word);
    if (spec === null) continue;
    if (spec.unknown) writes.push(write(null, null));
    else writes.push(spec.source === "" ? write(spec.destination, null, true) : write(spec.destination, spec.source));
  }
  return only(writes);
}

function fetchWrites({ operands }) {
  const writes = [];
  for (const word of operands.slice(1)) {
    const spec = refspecOf(word);
    if (spec === null || (!spec.unknown && !spec.forced)) continue;
    writes.push(write(spec.unknown ? null : spec.destination, null));
  }
  return only(writes);
}

const HANDLERS = { branch: branchWrites, "update-ref": updateRefWrites, "symbolic-ref": symbolicRefWrites, push: pushWrites, fetch: fetchWrites };

export function refWrites(command) {
  if (command.tool !== "git" || command.verb === null) return NONE;
  const handler = HANDLERS[command.verb];
  return handler === undefined ? NONE : handler(command);
}
