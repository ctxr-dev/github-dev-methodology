import { groupOf } from "./groups.mjs";

export const ROW_FIELDS = Object.freeze(["group", "repo", "key", "branch", "path", "pr", "state", "reason", "since", "needs_you"]);

export function statusRow({ repo, group = null, key = null, branch = null, path = null, pr = null, since = null, verdict = null }) {
  const state = verdict?.verdict ?? null;
  const needsYou = Boolean(verdict?.needs_you);
  return Object.freeze({
    group: group ?? groupOf({ state, needs_you: needsYou }),
    repo,
    key,
    branch,
    path,
    pr,
    state,
    reason: verdict?.reason ?? null,
    since: verdict?.since ?? since,
    needs_you: needsYou,
  });
}
