export const BRANCH_PREFIX = "refs/heads/";
export const PIN_PREFIX = "refs/calmer/pruned/";

const NONE = Object.freeze({ stdin: false, allBranches: false, writes: Object.freeze([]) });
const HEAD = "HEAD";

const any = (options, names, letters = []) => options.some((option) => names.some((name) => option.names.includes(name)) || letters.includes(option.letter));
const known = (word) => word !== undefined && !word.unreadable;
const textOf = (word) => (known(word) ? word.value : null);
const branchRef = (name) => (name.startsWith("refs/") ? name : `${BRANCH_PREFIX}${name}`);
const branchTarget = (word) => {
  const name = textOf(word);
  return name === null ? null : branchRef(name);
};
const valueAt = (operands, index) => (operands.length > index ? textOf(operands[index]) : HEAD);
const write = (ref, value, deleted = false) => ({ ref, value, deleted });
const only = (writes) => ({ ...NONE, writes });

function overwrite(operands) {
  if (operands.length === 0) return [];
  const source = operands.length > 1 ? branchTarget(operands[0]) : HEAD;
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
  if (force && operands.length > 0) return only([write(branchTarget(operands[0]), valueAt(operands, 1))]);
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
  const forced = word.value.startsWith("+");
  if (!known(word)) return { unknown: true, forced };
  const body = forced ? word.value.slice(1) : word.value;
  const colon = body.indexOf(":");
  const destination = body.slice(colon + 1);
  return colon < 0 || destination === "" ? null : { unknown: false, forced, source: body.slice(0, colon), destination: branchRef(destination) };
}

function reachesBranches(destination) {
  const fixed = destination.slice(0, destination.indexOf("*"));
  return fixed.startsWith(BRANCH_PREFIX) || BRANCH_PREFIX.startsWith(fixed);
}

function refspecWrites(words, wanted, writeOf) {
  const writes = [];
  let allBranches = false;
  for (const word of words) {
    const spec = refspecOf(word);
    if (spec === null || !wanted(spec)) continue;
    if (spec.unknown) writes.push(write(null, null));
    else if (spec.destination.includes("*")) allBranches ||= reachesBranches(spec.destination);
    else writes.push(writeOf(spec));
  }
  return { ...NONE, allBranches, writes };
}

const pushedWrite = (spec) => (spec.source === "" ? write(spec.destination, null, true) : write(spec.destination, spec.source));

function pushWrites({ options, operands }) {
  if (operands.length < 2 || operands[0].value !== ".") return NONE;
  const specs = operands.slice(1);
  if (any(options, ["delete"])) return only(specs.map((word) => write(branchTarget(word), null, true)));
  return refspecWrites(specs, () => true, pushedWrite);
}

function fetchWrites({ options, operands }) {
  const forcing = any(options, ["force"], ["f"]);
  return refspecWrites(operands.slice(1), (spec) => spec.forced || forcing, (spec) => write(spec.destination, null));
}

const HANDLERS = { branch: branchWrites, "update-ref": updateRefWrites, "symbolic-ref": symbolicRefWrites, push: pushWrites, fetch: fetchWrites, pull: fetchWrites };

export const REF_WRITING_VERBS = Object.freeze(Object.keys(HANDLERS));

export function refWrites(command) {
  if (command.tool !== "git" || command.verb === null) return NONE;
  const handler = HANDLERS[command.verb];
  return handler === undefined ? NONE : handler(command);
}
