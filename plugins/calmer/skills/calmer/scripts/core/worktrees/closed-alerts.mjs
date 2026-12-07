const ISSUE_NUMBER = /^[1-9]\d*$/;
const FINISHED_PULL = new Set(["merged", "closed"]);

async function pullOf(kit, head) {
  if (head.branch === null || typeof kit.evidence?.pullFor !== "function") return null;
  return kit.evidence.pullFor({ branch: head.branch });
}

async function issueOf(kit, head) {
  if (!ISSUE_NUMBER.test(head.key) || typeof kit.issues?.get !== "function") return null;
  return kit.issues.get(Number(head.key));
}

export async function closedAlerts(kit, head) {
  if (head.state !== "held") return [];
  try {
    const [pull, issue] = [await pullOf(kit, head), await issueOf(kit, head)];
    const alerts = [];
    if (FINISHED_PULL.has(pull?.state)) alerts.push(`${head.key}: its pull request #${pull.number} is ${pull.state} but the lease is still held`);
    if (issue?.state === "CLOSED") alerts.push(`${head.key}: its issue is closed but the lease is still held`);
    return alerts;
  } catch (error) {
    return [`${head.key}: could not check its pull request or issue: ${error.message}`];
  }
}
