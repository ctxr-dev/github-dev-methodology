import { readFileSync } from "node:fs";
import { join } from "node:path";
import { bufferIo } from "../tools/gate/cli.mjs";
import { writeSection } from "../tools/gate/record.mjs";
import { CHECK_STEPS } from "../tools/gate/verify.mjs";
import { REPO_ROOT, checkoutModule, git, makeRepo, put } from "./helpers.mjs";

const passing = (name) => ({ name, total: 1, failed: 0, skipped: 0 });
const readJson = (path) => JSON.parse(readFileSync(join(REPO_ROOT, path), "utf8"));

export const ownerMerge = () => readJson("openspec/ownership/_lists.json").ownerMerge;
export const gatePrefixes = () => readJson("openspec/ownership/process-tooling.json").prefixes;

export function pullRequestChanging(path, { existing }) {
  const repo = makeRepo({ ownerMerge: ownerMerge(), extra: existing ? { [path]: "export const original = true;\n" } : {} });
  git(repo.root, "push", "-q", "--no-verify", "origin", "main");
  git(repo.root, "checkout", "-q", "-b", "feat/x");
  put(repo.root, path, "export const original = false;\n");
  repo.commit(`change ${path}`);
  writeSection({ cwd: repo.root, commit: repo.head(), state: repo.state, section: "check", entries: CHECK_STEPS.map(passing), env: {} });
  return repo;
}

export async function merge(repo) {
  const calls = [];
  const read = { headRefOid: repo.head(), headRefName: "feat/x", baseRefName: "main", isCrossRepository: false };
  const gh = (args) => (calls.push(args), args[1] === "view" ? JSON.stringify(read) : "merged\n");
  const io = bufferIo({ env: { GATE_ACCOUNT_HOME: repo.account }, cwd: repo.root });
  const { main } = await checkoutModule(repo, "merge.mjs");
  const code = await main(["7"], io, { gh, bootstrapCheck: () => [] });
  return { code, io, merges: calls.filter((args) => args[1] === "merge") };
}
