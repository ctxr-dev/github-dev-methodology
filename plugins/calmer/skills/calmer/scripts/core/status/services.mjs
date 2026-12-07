import { attention } from "../attention.mjs";
import { capabilityOf } from "../ports.mjs";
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
  return { judge: (snapshot, lease, ref) => attention({ snapshot, reviewers: inputs.reviewers, policy: inputs.policyFor(ref?.id), authority: inputs.authority, lease, now, pollState: { unknownReads: 0 } }), problems: [] };
}

function lookupOf(kit, changeHost) {
  if (typeof kit.evidence?.pullFor === "function") return (query) => kit.evidence.pullFor(query);
  return capabilityOf({ changeHost }, "changeHost.pullFor") === undefined ? null : (query) => changeHost.pullFor(query);
}

export function pullServices({ ctx, kit, identity, wanted }) {
  const off = typeof ctx.providerOff === "string" && ctx.providerOff !== "" ? ctx.providerOff : null;
  const unread = (...warnings) => ({ services: {}, warnings: off === null ? warnings : [off] });
  if (!wanted || ctx.profile === "branches-only") return unread();
  const changeHost = ctx.changeHost ?? null;
  if (changeHost === null) return unread(NO_PULL_SOURCE);
  const lookup = lookupOf(kit, changeHost);
  if (lookup === null) return unread(NO_PULL_SOURCE);
  const { judge, problems } = judgeOf(ctx, kit.now());
  const services = {
    pullFor: async (entry) => {
      if (entry.branch === null) return null;
      const pull = await lookup({ branch: entry.branch, tip: entry.tip });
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
