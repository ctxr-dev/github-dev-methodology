import { SANDBOX_SLUG } from "./identity.mjs";

const REPO = `repos/${SANDBOX_SLUG}`;
const GONE = /HTTP 404|Reference does not exist/i;
const README = "# calmer-e2e-sandbox\n\nA scratch repository for the Calmer live end-to-end run. Every object a run creates carries a run id, and the run closes or deletes it before it ends.\n";

export function seedSandbox(call) {
  const branches = call("GET", `${REPO}/branches?per_page=1`);
  if (!branches.ok) return { ok: false, seeded: false, detail: branches.text };
  if (Array.isArray(branches.data) && branches.data.length > 0) return { ok: true, seeded: false, detail: "the sandbox already has a branch" };
  const first = call("PUT", `${REPO}/contents/README.md`, { message: "chore: seed the sandbox", content: Buffer.from(README).toString("base64") });
  return first.ok ? { ok: true, seeded: true, detail: "the first commit was written" } : { ok: false, seeded: false, detail: first.text };
}

export function selectRunObjects({ runId, pulls, issues }) {
  return {
    pulls: pulls.filter((pull) => String(pull.head?.ref ?? "").includes(runId)).map((pull) => pull.number),
    issues: issues.filter((issue) => issue.pull_request === undefined && String(issue.title ?? "").includes(runId)).map((issue) => issue.number),
  };
}

export function cleanupRun(call, names) {
  const failed = [];
  const attempt = (method, path, body, tolerateGone = false) => {
    const answer = call(method, path, body);
    if (!answer.ok && !(tolerateGone && GONE.test(answer.text))) failed.push(`${method} ${path}: ${answer.text}`);
    return answer;
  };
  const pulls = attempt("GET", `${REPO}/pulls?state=open&per_page=100`);
  const issues = attempt("GET", `${REPO}/issues?state=open&per_page=100`);
  const chosen = selectRunObjects({ runId: names.runId, pulls: pulls.ok ? pulls.data : [], issues: issues.ok ? issues.data : [] });
  for (const number of chosen.pulls) attempt("PATCH", `${REPO}/pulls/${number}`, { state: "closed" });
  for (const number of chosen.issues) attempt("PATCH", `${REPO}/issues/${number}`, { state: "closed", state_reason: "not_planned" });
  for (const branch of [names.headBranch, names.queueBranch, names.baseBranch]) attempt("DELETE", `${REPO}/git/refs/heads/${branch}`, undefined, true);
  for (const label of [names.archivedLabel, names.label]) attempt("DELETE", `${REPO}/labels/${encodeURIComponent(label)}`, undefined, true);
  return { failed, closed: chosen };
}
