import { loadProtectedFacts, protectedVerdict } from "./protected.mjs";

export function productionContext(context) {
  const facts = context.protectedFacts ?? loadProtectedFacts({ account: context.account, env: context.env, cwd: context.cwd, realpath: context.realpath, guardData: context.guardData });
  return {
    ...context,
    protectedFacts: facts,
    account: context.account ?? facts.account,
    calmerHome: context.calmerHome ?? facts.calmerHome,
    realpath: context.realpath ?? facts.realpath,
    protectedVerdict: context.protectedVerdict ?? protectedVerdict,
  };
}
