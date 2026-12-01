import { CHANGE_HOST_METHODS, CHANGE_HOST_TOOLS, WORK_ITEM_METHODS } from "../../plugins/calmer/skills/calmer/scripts/core/ports.mjs";

const BOTH = Object.freeze({ changeHost: true, workItems: true });

export function createFakeProvider({ id = "fake", offers = BOTH, snapshots = {}, texts = {}, patterns = [], facts = {}, items = new Map() } = {}) {
  const calls = [];
  const recorded = (name, handler) => async (...args) => {
    calls.push({ name, args });
    return handler(...args);
  };
  const changeHostHandlers = {
    snapshot: (ref) => {
      const found = snapshots[ref?.id ?? ref];
      if (found === undefined) throw new Error(`the fake provider has no snapshot for ${ref?.id ?? ref}`);
      return found;
    },
    merge: () => ({ merged: true }),
    requestReviews: (ref, logins) => ({ requested: logins }),
    reply: () => ({ posted: true }),
    resolveThread: () => ({ resolved: true }),
    rerunChecks: () => ({ rerun: true }),
    checks: () => [],
    queue: () => null,
    refUrl: ({ kind, ...parts }) => `https://fake.example/${id}/${kind}/${Object.values(parts).join("/")}`,
    readText: (ref) => texts[ref?.id ?? ref] ?? "",
    pullFor: () => null,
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
  const group = (names, handlers, prefix) => Object.fromEntries(names.map((name) => [name, recorded(`${prefix}.${name}`, handlers[name])]));
  const changeHost = offers.changeHost ? group([...CHANGE_HOST_METHODS, ...CHANGE_HOST_TOOLS], changeHostHandlers, "changeHost") : undefined;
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
