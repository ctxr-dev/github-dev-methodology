import { parsePullArgument } from "../reviewers/pull-ref.mjs";

export function leaseOfPullFor({ changeHost, identity, ref }) {
  const answers = new Map();
  const carries = async (branch) => {
    if (!answers.has(branch)) {
      const pull = await changeHost.pullFor({ branch });
      answers.set(branch, pull !== null && pull !== undefined && parsePullArgument(String(pull.number), identity)?.id === ref.id);
    }
    return answers.get(branch);
  };
  return async function leaseOfPull(lease) {
    if (lease === null || lease === undefined || typeof changeHost?.pullFor !== "function") return null;
    try {
      return (await carries(lease.branch)) ? lease : null;
    } catch {
      return null;
    }
  };
}
