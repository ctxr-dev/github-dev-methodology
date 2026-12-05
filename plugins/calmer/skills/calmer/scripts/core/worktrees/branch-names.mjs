import { NamingError } from "../naming/errors.mjs";
import { findKey } from "../naming/parse.mjs";

const ISSUE_NUMBER = /^[1-9]\d*$/;
const lines = (text) => (text ?? "").split("\n").filter(Boolean);

function ownerOf(branch, pattern) {
  const found = findKey(branch, pattern);
  return found.state === "one" ? found.key : null;
}

export function takenBranches(kit) {
  const { git, chains, repository: repo } = kit;
  const names = lines(git.text(repo.root, ["for-each-ref", "--format=%(refname:short)", "refs/heads"]));
  const taken = new Map(names.map((name) => [name, ownerOf(name, kit.keyPattern)]));
  for (const { head } of chains.summary(repo.identity)) if (head?.branch) taken.set(head.branch, head.key);
  return taken;
}

async function issueTitle(kit, key) {
  if (!ISSUE_NUMBER.test(key) || typeof kit.issues?.get !== "function") return null;
  const issue = await kit.issues.get(Number(key));
  return issue?.title ?? null;
}

export async function renderedBranch(kit, { key, type = null, title = null }) {
  if (typeof kit.branchFor !== "function") return { branch: key.toLowerCase() };
  try {
    const wording = title ?? (await issueTitle(kit, key));
    return { branch: kit.branchFor({ key, type: type ?? undefined, title: wording ?? undefined, existing: takenBranches(kit) }) };
  } catch (error) {
    if (!(error instanceof NamingError)) throw error;
    return { problem: `calmer: ${error.message}: give it with --title or --type, or name the branch with --branch` };
  }
}
