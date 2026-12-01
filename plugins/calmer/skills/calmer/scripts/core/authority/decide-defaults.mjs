import { contributeFacts } from "./contribute-facts.mjs";
import { loadProtectedFacts, protectedVerdict } from "./protected.mjs";

const gitOf = (exec) => (args, cwd) => exec.run("git", args, { cwd });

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
    contributeFacts: context.contributeFacts ?? (context.exec === undefined ? undefined : contributeFacts({ git: gitOf(context.exec), cwd: context.cwd, calmerHome, forkIdentities: context.forkIdentities })),
  };
}
