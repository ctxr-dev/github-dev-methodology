import { isAbsolute } from "node:path";
import { accountFolder, defaultHome, legacyWorktreesRoot } from "../paths.mjs";
import { shippedGuardData } from "./guard-shipped.mjs";
import { splitComponents } from "./path-glob.mjs";
import { accountHomeOf, loadProtectedFacts } from "./protected-facts.mjs";
import { resolveTargets } from "./protected-resolve.mjs";
import { compileProtectedSet, literalMatches, patternMatches, reachMatches } from "./protected-set.mjs";
import { createPhysical, nativeRealpath } from "./resolve-path.mjs";

const text = (value) => typeof value === "string" && value !== "";

function normalized(given) {
  const account = text(given.account) ? given.account : accountFolder();
  const calmerHome = text(given.calmerHome) && isAbsolute(given.calmerHome) ? given.calmerHome : defaultHome(account);
  return {
    account,
    calmerHome,
    cwd: typeof given.cwd === "string" && isAbsolute(given.cwd) ? given.cwd : null,
    env: given.env ?? {},
    recordedTools: given.recordedTools ?? [],
    gitConfigFiles: given.gitConfigFiles ?? [],
    ompCatalogs: given.ompCatalogs ?? [],
    ompSources: given.ompSources ?? [],
    gitDirs: given.gitDirs ?? [],
    worktreeRoots: given.worktreeRoots ?? [legacyWorktreesRoot(calmerHome)],
    realpath: given.realpath ?? nativeRealpath,
  };
}

let judged = 0;

export const pathJudgmentsSpent = () => judged;

function matchesOf(set, alternatives) {
  judged += 1;
  const literal = alternatives.filter((alternative) => !alternative.pattern).flatMap((alternative) => literalMatches(set, alternative.components));
  const patterns = alternatives.filter((alternative) => alternative.pattern).map((alternative) => alternative.components);
  const found = new Map();
  for (const match of [...literal, ...(patterns.length > 0 ? patternMatches(set, patterns) : [])]) found.set(`${match.id}:${match.how}`, match);
  return [...found.values()];
}

export function createKit(context) {
  const facts = normalized(context.protectedFacts ?? loadProtectedFacts({ account: context.account, env: context.env, cwd: context.cwd, realpath: context.realpath, guardData: context.guardData }));
  const data = context.guardData ?? shippedGuardData();
  const physical = createPhysical(facts.realpath);
  const set = compileProtectedSet(data.protectedPaths, facts, physical);
  const cwd = text(context.cwd) && isAbsolute(context.cwd) ? context.cwd : null;
  const env = { account: facts.account, calmerHome: facts.calmerHome, cwd, physical, homeOf: context.homeOf ?? accountHomeOf(facts.account) };
  const resolver = context.resolveTargets ?? resolveTargets;
  const resolved = new WeakSet();
  const memo = new Map();
  const judgments = new Map();

  function resolve(source, options) {
    const cacheable = options === undefined && typeof source === "object";
    if (cacheable && memo.has(source)) return memo.get(source);
    const targets = resolver(source, env, options);
    for (const target of targets) resolved.add(target);
    if (cacheable) memo.set(source, targets);
    return targets;
  }

  function judge(target) {
    if (!resolved.has(target)) throw new TypeError("protected: a word was judged that the resolver did not resolve");
    if (target.kind !== "path") return [];
    const key = JSON.stringify(target.alternatives);
    if (!judgments.has(key)) judgments.set(key, matchesOf(set, target.alternatives));
    return [...judgments.get(key)];
  }

  function reach(target) {
    if (!resolved.has(target)) throw new TypeError("protected: a word was reached that the resolver did not resolve");
    return target.kind === "path" ? reachMatches(set, target.alternatives) : [];
  }

  return {
    facts,
    env,
    cwd,
    cwdComponents: cwd === null ? null : physical(splitComponents(cwd)),
    physical,
    readers: new Set(data.readers.readers),
    cdpath: text(facts.env.CDPATH),
    resolve,
    resolveWhole: (source) => resolve(source, { whole: true }),
    judge,
    reach,
  };
}
