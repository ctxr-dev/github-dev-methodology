import { load } from "./load.mjs";

const { RequestFailed } = await load("core/request/errors.mjs");

export function createFakeStore({ viewer = "me", types = ["Epic", "Task"], labels = ["type:epic", "area:core"], fields = [], foreign = [], dropFields = false, dropBlocked = false, loseNext = 0, rejectNext = 0 } = {}) {
  const issues = [];
  const calls = [];
  const state = { loseNext, rejectNext };
  const pre = {
    viewer, repositoryId: "R1", ownerKind: "organization",
    types: new Map(types.map((name) => [name, `T_${name}`])),
    fields: new Map(fields.map((field) => [field.name, field])),
    labels: new Map(labels.map((name) => [name, `L_${name}`])),
  };
  const byId = (id) => issues.find((issue) => issue.id === id);
  const shape = (issue) => ({
    number: issue.number, id: issue.id, url: issue.url, title: issue.title, state: "OPEN", body: issue.body, kind: "task", typeName: issue.typeName,
    labels: issue.labels, author: { login: issue.author, association: "OWNER" }, parent: issue.parentId === null ? null : byId(issue.parentId).number,
    blockers: issue.blockedBy.map((id) => ({ number: byId(id).number, state: "OPEN" })), updatedAt: null, fields: issue.fields,
  });
  const store = {
    calls, issues, state,
    async preflight() {
      calls.push("preflight");
      return pre;
    },
    async create(input) {
      calls.push("create");
      if (state.rejectNext > 0) {
        state.rejectNext -= 1;
        throw new RequestFailed("Title can't be blank", { status: 422 });
      }
      const number = issues.length + 1;
      const known = [...pre.fields.values()];
      const stored = new Map();
      for (const field of dropFields ? [] : input.issueFields ?? []) stored.set(known.find((entry) => entry.id === field.fieldId).name, String(field.textValue ?? field.numberValue ?? field.singleSelectOptionId));
      if (state.loseNext < 0) {
        state.loseNext += 1;
        throw new RequestFailed("Bad Gateway", { status: 502 });
      }
      const issue = {
        number, id: `I_${number}`, url: `https://github.com/o/r/issues/${number}`, title: input.title, body: input.body, author: viewer,
        typeName: [...pre.types].find(([, id]) => id === input.issueTypeId)?.[0] ?? null, labels: (input.labelIds ?? []).map((id) => id.slice(2)),
        parentId: input.parentIssueId ?? null, blockedBy: [], fields: stored, input,
      };
      issues.push(issue);
      if (state.loseNext > 0) {
        state.loseNext -= 1;
        throw new RequestFailed("Bad Gateway", { status: 502 });
      }
      return { id: issue.id, number, url: issue.url };
    },
    async readback(number) {
      calls.push("readback");
      const issue = issues.find((entry) => entry.number === number);
      return issue === undefined ? null : shape(issue);
    },
    async addBlockedBy({ issueId, blockingIssueId }) {
      calls.push("addBlockedBy");
      if (!dropBlocked && !byId(issueId).blockedBy.includes(blockingIssueId)) byId(issueId).blockedBy.push(blockingIssueId);
      return { added: true };
    },
    async findMarked({ planId, mine = false }) {
      calls.push(mine ? "findMine" : "findMarked");
      const pool = [...issues.map((issue) => ({ ...issue })), ...foreign];
      const marker = new RegExp(`<!-- plan=${planId}:([A-Za-z][A-Za-z0-9_-]{0,31}) -->`, "g");
      return pool.filter((issue) => !mine || issue.author === viewer).flatMap((issue) => [...issue.body.matchAll(marker)].map((match) => ({ key: match[1], id: issue.id, number: issue.number, url: issue.url, author: issue.author })));
    },
    async ensureMilestone(title) {
      calls.push(`milestone:${title}`);
      return `M_${title}`;
    },
  };
  return store;
}

export function memoryLedger(initial = null) {
  const ledger = { value: initial === null ? null : structuredClone(initial), writes: 0 };
  return Object.assign(ledger, {
    async read() {
      return ledger.value === null ? null : structuredClone(ledger.value);
    },
    async write(state) {
      ledger.writes += 1;
      ledger.value = structuredClone(state);
    },
  });
}

export const planOf = (items, extra = {}) => ({ plan_id: "p1", repo: "o/r", items, ...extra });
