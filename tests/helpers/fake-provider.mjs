import { CHANGE_HOST_METHODS, CHANGE_HOST_TOOLS, WORK_ITEM_METHODS } from "../../plugins/calmer/skills/calmer/scripts/core/ports.mjs";

const BOTH = Object.freeze({ changeHost: true, workItems: true });
const BUCKETS = Object.freeze(["userLogins", "botLogins", "teamSlugs"]);
const REF_KINDS = Object.freeze(["commit", "file", "pr", "issue"]);

const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value) => typeof value === "string" && value !== "";
const param = (name, test, expected) => Object.freeze({ name, test, expected });

const ref = param("ref", (value) => isText(value) || (isObject(value) && (isText(value.id) || Number.isInteger(value.number))), "a pull request reference: a string or an object with an id or a number");
const threadId = param("threadId", isText, "a non-empty string");
const options = param("options", isObject, "an object");
const query = param("query", isObject, "an object");
const wanted = param("wanted", (value) => isObject(value) && BUCKETS.every((group) => value[group] === undefined || (Array.isArray(value[group]) && value[group].every(isText))), "an object whose userLogins, botLogins and teamSlugs are lists of names");
const body = param("body", isText, "a non-empty string");
const runIds = param("runIds", (value) => Array.isArray(value) && value.length > 0 && value.every((id) => Number.isInteger(id) && id >= 1), "a non-empty list of whole run numbers");
const spec = param("spec", (value) => isObject(value) && REF_KINDS.includes(value.kind), `an object whose kind is one of ${REF_KINDS.join(", ")}`);

const signature = (min, ...params) => Object.freeze({ min, max: params.length, params: Object.freeze(params) });

export const CHANGE_HOST_SIGNATURES = Object.freeze({
  snapshot: signature(1, ref, options),
  merge: signature(1, ref, options),
  requestReviews: signature(2, ref, wanted),
  reply: signature(3, ref, threadId, body),
  resolveThread: signature(2, ref, threadId),
  rerunChecks: signature(2, ref, runIds),
  checks: signature(1, ref),
  queue: signature(1, ref),
  refUrl: signature(1, spec),
  readText: signature(1, ref, options),
  pullFor: signature(1, query),
  openPullsOfMine: signature(0),
});

function shapeProblem(name, { min, max, params }, args) {
  if (args.length < min || args.length > max) return `${name} takes ${min === max ? min : `${min} to ${max}`} arguments, not ${args.length}`;
  const bad = params.find(({ test }, at) => at < args.length && !test(args[at]));
  return bad === undefined ? null : `${name} needs ${bad.name} to be ${bad.expected}, not ${JSON.stringify(args[params.indexOf(bad)])}`;
}

export function createFakeProvider({ id = "fake", offers = BOTH, snapshots = {}, texts = {}, patterns = [], facts = {}, items = new Map() } = {}) {
  const calls = [];
  const recorded = (name, handler, shape) => async (...args) => {
    const problem = shape === undefined ? null : shapeProblem(name.split(".")[1], shape, args);
    if (problem !== null) throw new TypeError(`the fake provider refuses a call outside the port: ${problem}`);
    calls.push({ name, args });
    return handler(...args);
  };
  const changeHostHandlers = {
    snapshot: (ref) => {
      const found = snapshots[ref?.id ?? ref];
      if (found === undefined) throw new Error(`the fake provider has no snapshot for ${ref?.id ?? ref}`);
      return found;
    },
    merge: () => ({ accepted: true, status: 200 }),
    requestReviews: (ref, wanted) => ({ requested: BUCKETS.flatMap((group) => wanted[group] ?? []), unavailable: false }),
    reply: (ref, thread) => ({ posted: true, id: `${id}-comment-on-${thread}`, url: `https://fake.example/${id}/comment/${thread}` }),
    resolveThread: () => ({ resolved: true }),
    rerunChecks: (ref, runIds) => ({ rerun: true, runs: [...runIds] }),
    checks: () => [],
    queue: () => ({ state: "open", enabled: false, entry: null }),
    refUrl: ({ kind, ...parts }) => `https://fake.example/${id}/${kind}/${Object.values(parts).join("/")}`,
    readText: (ref) => texts[ref?.id ?? ref] ?? [],
    pullFor: () => null,
    openPullsOfMine: () => [],
  };
  const workItemHandlers = {
    get: (key) => items.get(key) ?? null,
    list: () => [...items.values()],
    create: (item) => {
      items.set(item.key, item);
      return item;
    },
    claim: (key, who) => {
      items.set(key, { ...items.get(key), assignee: who });
      return items.get(key);
    },
  };
  const group = (names, handlers, prefix, shapes = {}) => Object.fromEntries(names.map((name) => [name, recorded(`${prefix}.${name}`, handlers[name], shapes[name])]));
  const changeHost = offers.changeHost ? group([...CHANGE_HOST_METHODS, ...CHANGE_HOST_TOOLS], changeHostHandlers, "changeHost", CHANGE_HOST_SIGNATURES) : undefined;
  const workItems = offers.workItems ? group(WORK_ITEM_METHODS, workItemHandlers, "workItems") : undefined;
  const capabilities = [offers.changeHost ? "change-host" : null, offers.workItems ? "work-items" : null].filter(Boolean);
  const plain = (name, value) => () => {
    calls.push({ name, args: [] });
    return value;
  };
  return {
    id, capabilities, changeHost, workItems, governance: {},
    probes: plain("probes", []), contracts: plain("contracts", []), guardPatterns: plain("guardPatterns", patterns), scopeFacts: plain("scopeFacts", facts),
    calls,
  };
}
