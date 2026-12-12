import assert from "node:assert/strict";
import { test } from "node:test";
import { finalize } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide-engine.mjs";
import { lockHits } from "../../plugins/calmer/skills/calmer/scripts/core/authority/lock-classify.mjs";
import { judgeHits } from "../../plugins/calmer/skills/calmer/scripts/core/authority/lock-judge.mjs";
import { unwrap } from "../../plugins/calmer/skills/calmer/scripts/core/authority/unwrap.mjs";
import { PERMISSIONS, STRICT_PER_CLIENT, CLIENTS, leasedFacts, matrixContext } from "./lib/matrix-kit.mjs";

const OTHER = "https://example.com/acme/widgets.git";
const OWN = "https://github.com/o/r.git";

const world = (push) => ({ permissions: { ...PERMISSIONS, push }, gitFacts: leasedFacts() });

async function judgeLocks(call, push, client = CLIENTS[0]) {
  const context = matrixContext({ ...world(push), client });
  const { units } = unwrap(call, { cwd: context.cwd, ...context.ports });
  const prepared = { ...context, units, markers: [] };
  const found = [];
  for (const unit of units) {
    const finding = await judgeHits(lockHits(unit, prepared), prepared);
    if (finding !== null) found.push(finding);
  }
  return finalize(found, prepared);
}

const REWRITING_CALLS = [
  `git -ccore.pager=cat push origin feat/x`,
  `git -cremote.origin.url=${OTHER} push origin feat/x`,
  `git -cremote.origin.pushurl=${OTHER} push origin feat/x`,
  `git -curl.${OTHER}.insteadOf=${OWN} push origin feat/x`,
  `GIT_CONFIG_COUNT=1 bash -c 'git push origin feat/x'`,
  `env GIT_CONFIG_COUNT=1 sh -c 'git push origin feat/x'`,
  `GIT_CONFIG_GLOBAL=/tmp/evil git push origin feat/x`,
  `git --config-env=remote.origin.url=NEW_URL push origin feat/x`,
  `GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=remote.origin.url GIT_CONFIG_VALUE_0=${OTHER} git push origin feat/x`,
  `GIT_CONFIG_PARAMETERS="'remote.origin.url=${OTHER}'" git push origin feat/x`,
  `env GIT_CONFIG_COUNT=1 git push origin feat/x`,
  `export GIT_CONFIG_COUNT=1; git push origin feat/x`,
  `git remote set-url origin ${OTHER} && git push origin feat/x`,
  `git remote set-url --push origin ${OTHER}; git push origin feat/x`,
  `git remote add fork ${OTHER} && git push fork feat/x`,
  `git config remote.origin.url ${OTHER} && git push origin feat/x`,
  `git config remote.origin.pushurl ${OTHER}; git push origin feat/x`,
  `git config --add url.${OTHER}.pushInsteadOf ${OWN} && git push origin feat/x`,
  `git config set remote.origin.url ${OTHER} && git push origin feat/x`,
  `bash -c 'git -cremote.origin.url=${OTHER} push origin feat/x'`,
  `export GIT_CONFIG_COUNT=1; bash -c 'git push origin feat/x'`,
  `git remote set-url origin ${OTHER}; sh -c 'git push origin feat/x'`,
];

const GIT_VARIABLES = ["GIT_CONFIG_PARAMETERS", "GIT_CONFIG_GLOBAL", "GIT_CONFIG_SYSTEM", "GIT_CONFIG_NOSYSTEM", "GIT_DIR", "GIT_COMMON_DIR", "GIT_WORK_TREE", "HOME", "XDG_CONFIG_HOME", "GIT_CONFIG_KEY_3", "GIT_CONFIG_VALUE_3"];
const VARIABLE_CALLS = GIT_VARIABLES.flatMap((name) => [`${name}=x git push origin feat/x`, `${name}=x bash -c 'git push origin feat/x'`, `env ${name}=x git push origin feat/x`, `export ${name}=x; git push origin feat/x`]);

const NOT_REWRITING_CALLS = [
  "git push origin feat/x",
  "git push upstream feat/x",
  "git push -u origin HEAD",
  "git -C /h/work/repo push origin feat/x",
  "git --no-pager push origin feat/x",
  "git push -o remote.origin.url=x origin feat/x",
  "GH_REPO=o/r git push origin feat/x",
];

test("a scoped push that carries a setting of remote.* or url.* in the same call is not a push to the remote of the lease, and the push lock asks", async () => {
  for (const call of [...REWRITING_CALLS, ...VARIABLE_CALLS]) {
    const answer = await judgeLocks(call, "scoped");
    assert.equal(answer.decision, "ask", call);
    assert.equal(answer.rule, "lock-push", call);
  }
});

test("under push=never the same calls are denied by the push lock", async () => {
  for (const call of REWRITING_CALLS) {
    const answer = await judgeLocks(call, "never");
    assert.equal(answer.decision, "deny", call);
    assert.equal(answer.rule, "lock-push", call);
  }
});

test("a call that sets no setting for git and reads or writes no remote still passes a scoped push of the leased branch", async () => {
  for (const call of NOT_REWRITING_CALLS) assert.equal((await judgeLocks(call, "scoped")).decision, "allow", call);
});

test("the ask is held back the way the client holds every ask, on every client", async () => {
  for (const call of [REWRITING_CALLS[1], REWRITING_CALLS[5], REWRITING_CALLS[9], REWRITING_CALLS[12]]) {
    const held = {};
    for (const client of CLIENTS) held[client.name] = (await judgeLocks(call, "scoped", client)).decision;
    assert.deepEqual(held, STRICT_PER_CLIENT, call);
  }
});
