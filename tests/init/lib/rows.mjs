const row = (id, category, requires = []) => ({
  id, type: "string", layers: ["global", "org", "repo"], default: "x", requires, since: 1, category, profile_derived: false, per_reviewer: false, yield: null, copy: null,
});

export const fixtureRows = () => new Map([
  row("profile", "work-structure"),
  row("tracker.kind", "work-structure"),
  row("done.wording", "task-quality", ["change-host"]),
  row("pr.size", "pull-requests"),
  row("review.enabled", "review", ["change-host"]),
  row("permissions.commit", "permissions"),
  row("transparency.commit_line", "transparency"),
  row("transparency.ai_notice", "transparency", ["change-host"]),
  row("worktrees.copy_list", "worktrees"),
].map((entry) => [entry.id, entry]));
