import { UPSTREAM_TARGET } from "../ports.mjs";
import { ensureKey } from "../secrets/allow.mjs";
import { recordRemote, urlIdentity } from "../secrets/scanrecord.mjs";

const [HOST] = UPSTREAM_TARGET.split("/");
const FORK_REMOTE = "fork";

export async function recordFork({ deps, fork }) {
  const { home, atomic } = deps;
  const key = await ensureKey({ home, atomic });
  await recordRemote({ home, atomic, key, repo: UPSTREAM_TARGET, name: FORK_REMOTE, urlId: urlIdentity(`https://${HOST}/${fork}.git`) });
}
