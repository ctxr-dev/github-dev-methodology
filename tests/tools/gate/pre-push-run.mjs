import { guarded } from "./cli.mjs";
import { EXIT } from "./errors.mjs";
import { isGatedRef, isReleaseRef } from "./gated-refs.mjs";
import { resolveCommit } from "./git.mjs";
import { ZERO_SHA } from "./push-lines.mjs";
import { accountHome, repoStateDir } from "./state.mjs";
import { verdictOf } from "./verdict.mjs";

function refusal(ref, problems) {
  const lines = problems.map((problem) => `  ${problem}`).join("\n");
  return `refused ${ref}: no gate record covers this commit\n${lines}\nrun npm run check on a clean tree (a tag also needs the release record), then push again\n`;
}

async function execute(io, { cwd, updates }) {
  const gated = updates.filter((update) => isGatedRef(update.remoteRef) && !ZERO_SHA.test(update.localSha));
  if (gated.length === 0) return EXIT.ok;
  const state = repoStateDir(cwd, accountHome(io.env));
  let refused = 0;
  for (const update of gated) {
    const verdict = verdictOf({ cwd, sha: resolveCommit(cwd, update.localSha), release: isReleaseRef(update.remoteRef), state });
    if (!verdict.ok) {
      refused += 1;
      io.err(refusal(update.remoteRef, verdict.problems));
    }
  }
  return refused === 0 ? EXIT.ok : EXIT.failed;
}

export const main = (argv, io, context) => guarded(io, () => execute(io, context));
