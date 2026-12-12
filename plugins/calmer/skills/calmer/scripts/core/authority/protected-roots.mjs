import { dirname, isAbsolute, join, resolve } from "node:path";

export function expandHome(value, account) {
  if (value === "~") return account;
  return value.startsWith("~/") ? join(account, value.slice(2)) : value;
}

const variableBases = (facts, name) => {
  const value = facts.env[name];
  if (typeof value !== "string" || value === "") return [];
  const full = expandHome(value, facts.account);
  if (isAbsolute(full)) return [full];
  const session = typeof facts.cwd === "string" ? [resolve(facts.cwd, full)] : [];
  return [...session, join(facts.account, full)];
};

function fromVariables(root, facts) {
  return [expandHome(root.default, facts.account), ...(root.variables ?? []).flatMap((name) => variableBases(facts, name))];
}

const withProfile = (bases, facts) => {
  const profile = [facts.env.OMP_PROFILE, facts.env.PI_PROFILE].find((value) => typeof value === "string" && value !== "");
  return profile === undefined ? bases : [...bases, ...bases.map((base) => join(base, "profiles", profile))];
};

const ompStateRoots = (root, facts) => withProfile([expandHome(root.default, facts.account), ...variableBases(facts, "XDG_STATE_HOME").map((base) => join(base, "omp"))], facts);

function ompRoots(root, facts) {
  const bases = [expandHome(root.default, facts.account)];
  const config = facts.env.PI_CONFIG_DIR;
  if (typeof config === "string" && config !== "") {
    bases.push(join(facts.account, config));
    if (isAbsolute(config)) bases.push(config);
  }
  bases.push(...variableBases(facts, "XDG_DATA_HOME").map((base) => join(base, "omp")));
  return withProfile(bases, facts);
}

export function rootBases(name, data, facts) {
  switch (name) {
    case "account":
      return [facts.account];
    case "accountParent":
      return [dirname(facts.account)];
    case "calmerHome":
      return [facts.calmerHome];
    case "state":
      return [join(facts.calmerHome, "state")];
    case "worktreesRoot":
      return facts.worktreeRoots;
    case "gitdir":
      return facts.gitDirs;
    case "ompRoot":
      return ompRoots(data.roots.ompRoot, facts);
    case "ompState":
      return ompStateRoots(data.roots.ompState, facts);
    case "ompAgent":
      return [...new Set([...fromVariables(data.roots.ompAgent, facts), ...ompRoots(data.roots.ompRoot, facts).map((base) => join(base, "agent"))])];
    default: {
      const root = data.roots[name];
      if (root === undefined) throw new Error(`protected-paths.json names the unknown variable {${name}}`);
      return fromVariables(root, facts);
    }
  }
}
