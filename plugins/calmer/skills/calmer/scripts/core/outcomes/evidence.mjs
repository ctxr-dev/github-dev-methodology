export function evidenceLine(snapshot, outcomes) {
  const rows = snapshot.checks ?? [];
  const checks = rows.length === 0 ? "no checks ran" : rows.filter((row) => row.state === "completed" && row.result === "success").length + " of " + rows.length + " checks passed";
  const people = outcomes.filter((outcome) => outcome.kind !== "check").map((outcome) => outcome.reviewer + " " + outcome.state);
  return ["head " + snapshot.headSha.slice(0, 7), checks, people.length === 0 ? "no reviewers" : people.join(", ")].join("; ");
}
