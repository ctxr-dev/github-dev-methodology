import { attention } from "../attention.mjs";
import { configOf, reviewInputsOf } from "../reviewers/context.mjs";
import { parsePullArgument } from "../reviewers/pull-ref.mjs";

export const NO_PULL_SOURCE = "pull requests are not read: this setup cannot find the pull request of a branch";

const refOf = (pull, identity) => parsePullArgument(Number.isInteger(pull.number) ? String(pull.number) : pull.url, identity);

function judgeOf(ctx, now) {
  if (typeof ctx.attention === "function") return { judge: (snapshot, lease) => ctx.attention(snapshot, { unknownReads: 0 }, lease), problems: [] };
  const config = configOf(ctx);
  if (config.failure !== undefined) return { judge: null, problems: config.failure.lines };
  const inputs = reviewInputsOf(config.read, ctx);
  if (inputs.problems.length > 0) return { judge: null, problems: inputs.problems };
  return { judge: (snapshot, lease) => attention({ snapshot, reviewers: inputs.reviewers, policy: inputs.policy, authority: inputs.authority, lease, now, pollState: { unknownReads: 0 } }), problems: [] };
}

export function pullServices({ ctx, kit, identity, wanted }) {
  if (!wanted) return { services: {}, warnings: [] };
  const changeHost = ctx.profile === "branches-only" ? null : (ctx.changeHost ?? null);
  if (changeHost === null) return { services: {}, warnings: [] };
  if (typeof kit.evidence?.pullFor !== "function") return { services: {}, warnings: [NO_PULL_SOURCE] };
  const { judge, problems } = judgeOf(ctx, kit.now());
  const services = {
    pullFor: async (entry) => {
      if (entry.branch === null) return null;
      const pull = await kit.evidence.pullFor({ branch: entry.branch, tip: entry.tip });
      if (pull === null || pull === undefined) return null;
      const ref = refOf(pull, identity);
      if (ref === null) throw new Error("the host gave a pull request with no usable number");
      return { ...pull, number: ref.number, ref };
    },
    snapshotOf: (pull) => changeHost.snapshot(pull.ref),
    judge,
  };
  return { services, warnings: problems };
}
