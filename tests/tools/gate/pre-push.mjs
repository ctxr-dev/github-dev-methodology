import { NoToolingError, runFromBase } from "./base-tooling.mjs";
import { guarded, runMain } from "./cli.mjs";
import { EXIT } from "./errors.mjs";
import { isGatedRef } from "./gated-refs.mjs";
import { hasObject, repoRoot, resolveCommit } from "./git.mjs";
import { ZERO_SHA, parsePushLines } from "./push-lines.mjs";

const FALLBACK_BASE = "refs/remotes/origin/main";

function baseTipFor(cwd, { remoteSha }) {
  if (!ZERO_SHA.test(remoteSha) && hasObject(cwd, remoteSha)) return resolveCommit(cwd, remoteSha);
  if (hasObject(cwd, FALLBACK_BASE)) return resolveCommit(cwd, FALLBACK_BASE);
  throw new NoToolingError("there is no base tip to take the gate tooling from: fetch origin first");
}

async function judge({ cwd, argv, io, update }) {
  try {
    const base = baseTipFor(cwd, update);
    return await runFromBase({ cwd, base, entry: "pre-push-run.mjs", argv, io, context: { cwd, updates: [update] } });
  } catch (error) {
    const gated = isGatedRef(update.remoteRef) && !ZERO_SHA.test(update.localSha);
    if (error instanceof NoToolingError && !gated) return EXIT.ok;
    throw error;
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
