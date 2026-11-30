import { NoToolingError, runFromBase } from "./base-tooling.mjs";
import { guarded, runMain } from "./cli.mjs";
import { EXIT } from "./errors.mjs";
import { isGatedRef } from "./gated-refs.mjs";
import { git, hasObject, repoRoot, resolveCommit } from "./git.mjs";
import { ZERO_SHA, parsePushLines } from "./push-lines.mjs";

const ORIGIN = "origin";
const FALLBACK_BASE = `refs/remotes/${ORIGIN}/main`;
const NO_BASE = "there is no base tip to take the gate tooling from: fetch origin first";

function freshFallbackBase(cwd) {
  const fetched = git(cwd, ["fetch", "-q", ORIGIN, `+refs/heads/main:${FALLBACK_BASE}`], { allowFailure: true });
  if (fetched.status !== 0 || !hasObject(cwd, FALLBACK_BASE)) throw new NoToolingError(NO_BASE);
  return resolveCommit(cwd, FALLBACK_BASE);
}

function baseTipFor(cwd, { remoteSha }) {
  if (!ZERO_SHA.test(remoteSha) && hasObject(cwd, remoteSha)) return resolveCommit(cwd, remoteSha);
  return freshFallbackBase(cwd);
}

async function judge({ cwd, argv, io, update }) {
  try {
    const base = baseTipFor(cwd, update);
    return await runFromBase({ cwd, base, entry: "pre-push-run.mjs", argv, io, context: { cwd, updates: [update] } });
  } catch (error) {
    const gated = isGatedRef(update.remoteRef) && !ZERO_SHA.test(update.localSha);
    if (gated) throw error;
    return EXIT.ok;
  }
}

async function execute(argv, io) {
  const updates = parsePushLines(io.stdin());
  if (updates.length === 0) return EXIT.ok;
  const cwd = repoRoot(io.cwd);
  let code = EXIT.ok;
  for (const update of updates) {
    const result = await judge({ cwd, argv, io, update });
    if (result !== EXIT.ok) code = result;
  }
  return code;
}

export const main = (argv, io) => guarded(io, () => execute(argv, io));

await runMain(import.meta.url, main);
