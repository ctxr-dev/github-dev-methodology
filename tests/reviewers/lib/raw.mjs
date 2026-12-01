import { readFileSync } from "node:fs";

export const MAPPING = JSON.parse(readFileSync(new URL("../../fixtures/reviewers/mapping.json", import.meta.url), "utf8"));
export const HEAD = "a".repeat(40);
export const NOW = "2026-12-01T09:31:00.000Z";
export const REF = { id: "github.com/o/r#7", host: "github.com", owner: "o", repo: "r", number: 7 };

export const actor = (login, type = "User") => ({ __typename: type, login, id: `id-${login}` });
export const run = (name, extra = {}) => ({ __typename: "CheckRun", name, status: "COMPLETED", conclusion: "SUCCESS", isRequired: true, checkSuite: { workflowRun: { runAttempt: 1 } }, ...extra });
export const comment = (login, extra = {}) => ({ body: "text", authorAssociation: "OWNER", lastEditedAt: null, author: actor(login), editor: null, ...extra });
export const botComment = (body, extra = {}) => ({ body, authorAssociation: "NONE", lastEditedAt: null, author: actor("review-bot", "Bot"), editor: null, ...extra });
export const threadOf = (comments, extra = {}) => ({ id: "T1", isResolved: false, isOutdated: false, comments: { pageInfo: { hasNextPage: false }, nodes: comments }, ...extra });

export function rawOf(overrides = {}) {
  const pull = {
    id: "PR_1", isDraft: false, headRefOid: HEAD, reviewDecision: null, mergeStateStatus: "CLEAN", updatedAt: NOW, authorAssociation: "OWNER", author: actor("octo"),
    assignees: { nodes: [] }, files: { pageInfo: { hasNextPage: false }, nodes: [{ path: "src/a.js" }] },
    reviewRequests: { nodes: [] }, reviews: { nodes: [] }, reviewThreads: { pageInfo: { hasNextPage: false }, nodes: [] }, timelineItems: { nodes: [] },
    head: { nodes: [{ commit: { oid: HEAD, statusCheckRollup: { state: "SUCCESS", contexts: { pageInfo: { hasNextPage: false }, nodes: [run("test")] } } } }] },
    recent: { nodes: [] }, mergeQueueEntry: null,
    baseRef: { branchProtectionRule: { requiredStatusCheckContexts: ["test"] }, rules: { nodes: [] }, target: { dotGithub: null, root: null, docs: null } },
    ...overrides,
  };
  return { viewerPermission: "WRITE", pullRequest: pull };
}

export const contextOf = (extra = {}) => ({ ref: REF, mapping: MAPPING, permissions: new Map(), severityMap: { nit: "lower", minor: "lower", critical: "top" }, seen: new Map(), nowIso: NOW, ...extra });
