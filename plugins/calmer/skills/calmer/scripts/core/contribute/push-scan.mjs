import { PART_CAP_BYTES, scanRange } from "../secrets/pushscan.mjs";
import { onePerSecret } from "./scan-dedup.mjs";

const MESSAGE_FILE = "commit message";
const LISTED = 5;
const SHORT_SHA = 7;
const UNCHECKED = "Calmer could not check every commit for secrets, so nothing was sent. Make the change smaller, then try again.";
const CANNOT_RUN = "Calmer could not check the commits for secrets because its secret-pattern list is missing or damaged. Nothing was sent. Run `calmer doctor` to repair it.";

function findingLine({ file, label, commit, line }) {
  const spot = `commit ${commit.slice(0, SHORT_SHA)}, line ${line}`;
  if (file === MESSAGE_FILE) return `A commit message holds what looks like a secret (${label}, ${spot}). Take it out, then try again.`;
  return `The diff holds what looks like a secret (${label}, in ${file}, ${spot}). Take it out, then try again.`;
}

const loaded = async (masker) => (await masker.scan("", { profile: "block" })).mode === "full";

export async function scanCommits({ exec, masker, worktree, commits }) {
  if (commits.length === 0) return [];
  if (!(await loaded(masker))) return [CANNOT_RUN];
  const ctx = { exec, cwd: worktree, masker: onePerSecret(masker), cap: PART_CAP_BYTES, rereadMerges: false, deadline: null };
  const outcome = await scanRange(ctx, commits.map(({ sha }) => ({ id: sha })));
  const shown = outcome.findings.slice(0, LISTED).map(findingLine);
  const rest = outcome.findings.length - shown.length;
  const unchecked = outcome.unreadable || outcome.tooLarge || outcome.binaryMerge;
  return [...shown, ...(rest > 0 ? [`And ${rest} more.`] : []), ...(unchecked ? [UNCHECKED] : [])];
}
