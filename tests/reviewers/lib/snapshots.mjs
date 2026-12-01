export const HEAD = "a".repeat(40);
export const OLD = "b".repeat(40);
const AT = "2026-12-01T09:05:00.000Z";

export const person = (login, extra = {}) => ({ id: `id-${login}`, login, kind: "human", association: "member", writeAccess: true, ...extra });
export const bot = (name, extra = {}) => ({ id: `id-${name}`, login: `${name}[bot]`, kind: "bot", association: "none", writeAccess: false, ...extra });
export const teamOf = (slug) => ({ id: `team-${slug}`, slug });

export function snapshotOf({ review = {}, ...overrides } = {}) {
  return {
    id: "github.com/o/r#7",
    headSha: HEAD,
    headPushedAt: "2026-12-01T09:00:00.000Z",
    viewerPermission: "write",
    draft: false,
    ci: { state: "completed", result: "success" },
    checks: [],
    reviews: [],
    threads: [],
    requested: [],
    decision: "none",
    mergeState: "clean",
    queue: null,
    history: { ciRedHeads: [], reviewRedHeads: [] },
    author: person("octo", { association: "owner" }),
    updatedAt: "2026-12-01T09:31:00.000Z",
    review: { nodeId: "PR_1", readyAt: null, asked: [], assignees: [], requestedTeams: [], paths: ["src/a.js"], pathsComplete: true, codeowners: null, rules: [], ...review },
    ...overrides,
  };
}

export const requestedRow = (who, at = AT) => ({ who, at });
export const reviewRow = (author, state, sha = HEAD) => ({ author, state, sha, at: "2026-12-01T09:10:00.000Z" });
export const askedRow = (kind, id, login) => ({ kind, id, login, at: AT });

export const entryOf = (name, fields = {}) => ({ name, kind: "human", who: name, id: `id-${name}`, when: "always", rules: {}, available: true, ...fields });
export const teamEntry = (slug, fields = {}) => entryOf(slug, { kind: "team", who: slug, id: `team-${slug}`, ...fields });
export const botEntry = (name, fields = {}) => entryOf(name, { kind: "bot", who: `${name}[bot]`, id: `id-${name}`, ...fields });

export const SETTINGS = Object.freeze({ draftFirst: "wait", requestLimit: 15, settleSeconds: 20, nativeBotRules: { copilot_code_review: "copilot-pull-request-reviewer[bot]" } });
