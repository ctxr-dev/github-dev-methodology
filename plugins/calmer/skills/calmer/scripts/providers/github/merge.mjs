import { FULL_SHA } from "../../core/merge/judge.mjs";
import { RequestFailed } from "../../core/request/errors.mjs";

export const MERGE_METHODS = Object.freeze(["squash", "rebase", "merge"]);

const REFUSALS = Object.freeze({
  405: "GitHub says this pull request cannot be merged now",
  409: "the head of the pull request moved after it was checked, so nothing was merged",
  422: "GitHub refused the merge request",
});

export class MergeRefused extends Error {
  constructor(reason, { status = 0, cause } = {}) {
    super(`calmer: ${reason}`, { cause });
    this.name = "MergeRefused";
    this.reason = reason;
    this.status = status;
  }
}

export function createMerge({ transport }) {
  return async function merge(target, { sha, method }) {
    if (!FULL_SHA.test(String(sha))) throw new TypeError("calmer: a merge needs the full sha of the head that was checked");
    if (!MERGE_METHODS.includes(method)) throw new TypeError(`calmer: the merge method is one of ${MERGE_METHODS.join(", ")}`);
    let answer;
    try {
      answer = await transport.rest("PUT", `repos/${target.owner}/${target.repo}/pulls/${target.number}/merge-async`, { body: { sha, merge_method: method } });
    } catch (error) {
      if (error instanceof RequestFailed && Object.hasOwn(REFUSALS, error.status)) throw new MergeRefused(REFUSALS[error.status], { status: error.status, cause: error });
      throw error;
    }
    if (answer.body?.merged === false) throw new MergeRefused(String(answer.body.message ?? "GitHub did not merge"), { status: answer.status });
    return Object.freeze({ accepted: true, status: answer.status });
  };
}
