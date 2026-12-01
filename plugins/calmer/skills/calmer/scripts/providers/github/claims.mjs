const list = (numbers) => numbers.map((number) => `#${number}`).join(", ");

export async function claimIssue({ query, rest, scope, login }, { number, actor = "agent", stopIfHeld = false }) {
  const found = (await query("blockers", { owner: scope.owner, name: scope.repo, number })).repository?.issue;
  if (found === null || found === undefined) return { ok: false, refused: "missing", blockers: [], assignees: [], holders: [], lines: [`claim refused: issue #${number} was not found`] };
  const assignees = (found.assignees?.nodes ?? []).map((node) => node.login);
  const holders = assignees.filter((assignee) => assignee !== login);
  const read = { assignees, holders };
  if (found.state !== "OPEN") return { ok: false, refused: "closed", blockers: [], ...read, lines: [`claim refused: issue #${number} is not open`] };
  const open = found.blockedBy.nodes.filter((node) => node.state === "OPEN").map((node) => node.number);
  if (open.length > 0 && actor !== "human") return { ok: false, refused: "blocked", blockers: open, ...read, lines: [`claim refused: #${number} is blocked by open ${list(open)}`] };
  if (stopIfHeld && holders.length > 0) return { ok: false, refused: "held", blockers: open, ...read, lines: [`claim refused: #${number} is already assigned to ${holders.join(", ")}`] };
  await rest("POST", `repos/${scope.owner}/${scope.repo}/issues/${number}/assignees`, { body: { assignees: [login] } });
  const advisory = open.length > 0 ? [`advisory: #${number} is blocked by open ${list(open)}`] : [];
  return { ok: true, blockers: open, ...read, lines: [...advisory, `claimed #${number} for ${login}`] };
}
