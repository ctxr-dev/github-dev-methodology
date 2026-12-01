import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { PULL, roundWorld } from "./round-world.mjs";

export const SECRET_REPO = "acme-secret-repo";
export const LEAK = "Moved the check that " + SECRET_REPO + " also calls";
export const CLEAN = "Moved the check before the loop";
export const RECORD = Object.freeze({ v: 2, id: "FIX-1", key: "FIX-1", login: "patricia-pat", branch: "fix/fix-1", state: "opened", mode: "pull", pull: PULL, issue: null, fork: null });
const UPSTREAM_ORIGIN = "https://github.com/ctxr-dev/calmer.git";

function put(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

export function contributionWorld(t, { records = [RECORD], origin = UPSTREAM_ORIGIN, slug = "ctxr-dev/calmer", settings = null } = {}) {
  const world = roundWorld(t, { origin, slug });
  const acct = join(world.dir, "acct");
  put(join(acct, ".gitconfig"), "[user]\n\tname = Real Person\n\temail = real.person@acme.test\n");
  mkdirSync(join(world.home, "repos", "github.com", "acme-org", SECRET_REPO), { recursive: true });
  if (settings !== null) put(join(world.home, "config.json"), JSON.stringify({ v: 2, scope: "global", set: settings }));
  for (const record of records) put(join(world.home, "contrib", record.id, "record.json"), JSON.stringify(record));
  world.ctx.who = { home: acct, user: "patricia" };
  const addRecord = (record) => put(join(world.home, "contrib", record.id, "record.json"), JSON.stringify(record));
  return { ...world, acct, addRecord };
}
