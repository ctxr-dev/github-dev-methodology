const list = (numbers) => numbers.map((number) => `#${number}`).join(", ");

export async function claimIssue({ query, rest, scope, login }, { number, actor = "agent" }) {
  const found = (await query("blockers", { owner: scope.owner, name: scope.repo, number })).repository?.issue;
  if (found === null || found === undefined) return { ok: false, refused: "missing", blockers: [], lines: [`claim refused: issue #${number} was not found`] };
  if (found.state !== "OPEN") return { ok: false, refused: "closed", blockers: [], lines: [`claim refused: issue #${number} is not open`] };
  const open = found.blockedBy.nodes.filter((node) => node.state === "OPEN").map((node) => node.number);
  if (open.length > 0 && actor !== "human") return { ok: false, refused: "blocked", blockers: open, lines: [`claim refused: #${number} is blocked by open ${list(open)}`] };
  await rest("POST", `repos/${scope.owner}/${scope.repo}/issues/${number}/assignees`, { body: { assignees: [login] } });
  const advisory = open.length > 0 ? [`advisory: #${number} is blocked by open ${list(open)}`] : [];
  return { ok: true, blockers: open, lines: [...advisory, `claimed #${number} for ${login}`] };
}
