import { dirname, isAbsolute, join } from "node:path";

export function expandHome(value, account) {
  if (value === "~") return account;
  return value.startsWith("~/") ? join(account, value.slice(2)) : value;
}

const absoluteValue = (facts, name) => {
  const value = facts.env[name];
  if (typeof value !== "string" || value === "") return null;
  const full = expandHome(value, facts.account);
  return isAbsolute(full) ? full : null;
};

function fromVariables(root, facts) {
  const found = [expandHome(root.default, facts.account)];
  for (const name of root.variables ?? []) {
    const value = absoluteValue(facts, name);
    if (value !== null) found.push(value);
  }
  return found;
}

function ompRoots(root, facts) {
  const bases = [expandHome(root.default, facts.account)];
  const config = facts.env.PI_CONFIG_DIR;
  if (typeof config === "string" && config !== "") {
    bases.push(join(facts.account, config));
    if (isAbsolute(config)) bases.push(config);
  }
  const data = absoluteValue(facts, "XDG_DATA_HOME");
  if (data !== null) bases.push(join(data, "omp"));
  const profile = [facts.env.OMP_PROFILE, facts.env.PI_PROFILE].find((value) => typeof value === "string" && value !== "");
  return profile === undefined ? bases : [...bases, ...bases.map((base) => join(base, "profiles", profile))];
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
    case "ompAgent":
      return [...new Set([...fromVariables(data.roots.ompAgent, facts), ...ompRoots(data.roots.ompRoot, facts).map((base) => join(base, "agent"))])];
    default: {
      const root = data.roots[name];
      if (root === undefined) throw new Error(`protected-paths.json names the unknown variable {${name}}`);
      return fromVariables(root, facts);
    }
  }
}
