import { loadBaseTooling } from "./base-tooling.mjs";
import { guarded, runMain } from "./cli.mjs";
import { EXIT, GateError } from "./errors.mjs";
import { hasObject, repoRoot, resolveCommit } from "./git.mjs";
import { accountHome, repoStateDir } from "./state.mjs";
import { verdictWith } from "./verdict.mjs";

const ZERO_SHA = /^0+$/;
const GATED_REFS = [/^refs\/heads\/main$/, /^refs\/heads\/feat\/v2$/, /^refs\/tags\/v/];
const FALLBACK_BASE = "refs/remotes/origin/main";

export const isGatedRef = (ref) => GATED_REFS.some((pattern) => pattern.test(ref));

export const isReleaseRef = (ref) => ref.startsWith("refs/tags/v");

export function parsePushLines(text) {
  return text.split("\n").filter((line) => line.trim() !== "").map((line) => {
    const [localRef, localSha, remoteRef, remoteSha] = line.trim().split(/\s+/);
    return { localRef, localSha, remoteRef, remoteSha };
  });
}

export function baseTipFor(cwd, { remoteSha }) {
  if (!ZERO_SHA.test(remoteSha) && hasObject(cwd, remoteSha)) return remoteSha;
  if (hasObject(cwd, FALLBACK_BASE)) return resolveCommit(cwd, FALLBACK_BASE);
  throw new GateError("there is no base tip to take the gate tooling from: fetch origin first");
}

function refusal(ref, problems) {
  const lines = problems.map((problem) => `  ${problem}`).join("\n");
  return `refused ${ref}: no gate record covers this commit\n${lines}\nrun npm run check on a clean tree (a tag also needs the release record), then push again\n`;
}

async function execute(argv, io) {
  const updates = parsePushLines(io.stdin()).filter((update) => isGatedRef(update.remoteRef) && !ZERO_SHA.test(update.localSha));
  if (updates.length === 0) return EXIT.ok;
  const cwd = repoRoot(io.cwd);
  const state = repoStateDir(cwd, accountHome(io.env));
  let refused = 0;
  for (const update of updates) {
    const tooling = await loadBaseTooling({ cwd, base: baseTipFor(cwd, update) });
    try {
      const sha = resolveCommit(cwd, update.localSha);
      const verdict = verdictWith(tooling, { cwd, sha, release: isReleaseRef(update.remoteRef), state });
      if (!verdict.ok) {
        refused += 1;
        io.err(refusal(update.remoteRef, verdict.problems));
      }
    } finally {
      tooling.cleanup();
    }
  }
  return refused === 0 ? EXIT.ok : EXIT.failed;
}

export const main = (argv, io) => guarded(io, () => execute(argv, io));

await runMain(import.meta.url, main);
