import { contributeFacts } from "./contribute-facts.mjs";
import { loadProtectedFacts, protectedVerdict } from "./protected.mjs";

export function productionContext(context) {
  const facts = context.protectedFacts ?? loadProtectedFacts({ account: context.account, env: context.env, cwd: context.cwd, realpath: context.realpath, guardData: context.guardData });
  const calmerHome = context.calmerHome ?? facts.calmerHome;
  return {
    ...context,
    protectedFacts: facts,
    account: context.account ?? facts.account,
    calmerHome,
    realpath: context.realpath ?? facts.realpath,
    protectedVerdict: context.protectedVerdict ?? protectedVerdict,
    contributeFacts: context.contributeFacts ?? contributeFacts({ cwd: context.cwd, calmerHome, forkIdentities: context.forkIdentities }),
  };
}
