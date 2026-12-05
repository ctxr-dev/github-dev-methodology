import { unwrap } from "../../../plugins/calmer/skills/calmer/scripts/core/authority/unwrap.mjs";

const gh = (id, path, cls, step, extra = {}) => ({ id, form: "gh", path, class: cls, ...(step === undefined ? {} : { step }), ...extra });
const graphql = (name, cls, step) => ({ id: `gql-${name}`, form: "graphql", name, class: cls, ...(step === undefined ? {} : { step }) });
const rest = (id, method, route, cls, step) => ({ id, form: "rest", method, route, class: cls, ...(step === undefined ? {} : { step }) });

export const STUB_PATTERNS = Object.freeze([
  gh("gh-pr-merge", "pr merge", "merge", undefined, { unless: [{ optionAny: ["auto"] }] }),
  gh("gh-pr-merge-auto", "pr merge", "auto-merge", undefined, { when: [{ optionAny: ["auto"] }] }),
  gh("gh-stack-merge", "stack merge", "merge"),
  gh("gh-pr-create", "pr create", "pr", "create", { send: true }),
  gh("gh-pr-ready", "pr ready", "pr", "ready"),
  gh("gh-pr-comment", "pr comment", "pr", "comment", { send: true }),
  gh("gh-pr-review", "pr review", "pr", "review", { when: [{ optionAny: ["comment", "request-changes"] }], send: true }),
  gh("gh-pr-edit", "pr edit", "pr", "edit"),
  gh("gh-pr-close", "pr close", "pr", "close"),
  gh("gh-pr-reopen", "pr reopen", "pr", "reopen"),
  gh("gh-pr-lock", "pr lock", "pr", "lock"),
  gh("gh-pr-unlock", "pr unlock", "pr", "lock"),
  gh("gh-run-rerun", "run rerun", "pr", "rerun"),
  gh("gh-pr-update-branch", "pr update-branch", "push", "update-branch"),
  gh("gh-issue-comment", "issue comment", "pr", "comment", { issue: true, send: true }),
  gh("gh-issue-create", "issue create", "other", undefined, { send: true }),
  gh("gh-issue-close", "issue close", "pr", "close", { issue: true }),
  gh("gh-issue-edit", "issue edit", "pr", "edit", { issue: true }),
  gh("gh-repo-delete", "repo delete", "admin"),
  gh("gh-secret-set", "secret set", "admin"),
  graphql("mergePullRequest", "merge"),
  graphql("mergeBranch", "merge"),
  graphql("enqueuePullRequest", "merge"),
  graphql("enablePullRequestAutoMerge", "auto-merge"),
  graphql("createCommitOnBranch", "commit"),
  graphql("createRef", "push"),
  graphql("updateRef", "push"),
  graphql("updatePullRequestBranch", "push", "update-branch"),
  graphql("closePullRequest", "pr", "close"),
  graphql("deleteDiscussionComment", "always-deny"),
  rest("rest-merge", "PUT", "/repos/{owner}/{repo}/pulls/{n}/merge", "merge"),
  rest("rest-update-branch", "PUT", "/repos/{owner}/{repo}/pulls/{n}/update-branch", "push", "update-branch"),
  rest("rest-pr-close", "PATCH", "/repos/{owner}/{repo}/pulls/{n}", "pr", "close"),
  { ...rest("rest-issue-comment", "POST", "/repos/{owner}/{repo}/issues/{n}/comments", "other"), send: true },
  { ...graphql("addComment", "other"), send: true },
]);

export const PERMISSIONS = Object.freeze({ commit: "ask", push: "ask", pr: "ask", merge: "ask", auto_merge: "ask" });
export const withPermissions = (value) => Object.fromEntries(Object.keys(PERMISSIONS).map((key) => [key, value]));

export function contextOf(extra = {}) {
  const { permissions = PERMISSIONS, setUp = true, ...rest } = extra;
  return { client: "claude", cap: {}, config: { setUp, permissions }, patterns: STUB_PATTERNS, markers: [], lease: { branch: "feat/x" }, cwd: "/work/repo", ...rest };
}

export const ports = { cwd: "/work/repo", readGitAliases: () => "", readGhAliases: () => "", readScript: () => ({ kind: "unreadable" }) };

export async function findingsOf(rows, text, context = contextOf()) {
  const { units } = unwrap(text, ports);
  const found = [];
  for (const unit of units) for (const row of rows) {
    const result = await row.match(unit, context);
    if (result !== null && result !== undefined) found.push({ ...result, unit: unit.id });
  }
  return found;
}

export const decisionOf = (found) => (found.some((entry) => entry.decision === "deny") ? "deny" : found.some((entry) => entry.decision === "ask") ? "ask" : "allow");
