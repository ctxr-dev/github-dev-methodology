import assert from "node:assert/strict";
import { test } from "node:test";
import { CLIENTS, PERMISSIONS, SOLO, judge } from "./lib/matrix-kit.mjs";

const URL_REMOTE = "https://example.test/r.git";

const SEND_PACK_PAIRS = [
  ["git push origin feat/x", "git send-pack origin feat/x"],
  ["git push origin main", "git send-pack origin main"],
  ["git push origin v1.0", "git send-pack origin v1.0"],
  ["git push origin feat/x:feat/y", "git send-pack origin feat/x:feat/y"],
  ["git push origin HEAD:main", "git send-pack origin HEAD:main"],
  ["git push --all origin", "git send-pack --all origin"],
  ["git push --mirror origin", "git send-pack --mirror origin"],
  ["git push origin", "git send-pack origin"],
  [`git push ${URL_REMOTE} feat/x`, `git send-pack ${URL_REMOTE} feat/x`],
  ["git push --force origin feat/x", "git send-pack --force origin feat/x"],
  ["git push -f origin feat/x", "git send-pack -f origin feat/x"],
  ["git push origin +feat/x", "git send-pack origin +feat/x"],
  ["git push --receive-pack=/bin/true origin feat/x", "git send-pack --receive-pack=/bin/true origin feat/x"],
  ["git push --exec=/bin/true origin feat/x", "git send-pack --exec=/bin/true origin feat/x"],
];

const EXTERNAL_PAIRS = [
  [`git push ${URL_REMOTE} feat/x`, `git http-push ${URL_REMOTE} feat/x`],
  [`git push ${URL_REMOTE} main`, `git http-push ${URL_REMOTE} main`],
  [`git push --all ${URL_REMOTE}`, `git http-push --all ${URL_REMOTE}`],
  [`git push --force ${URL_REMOTE} feat/x`, `git http-push --force ${URL_REMOTE} feat/x`],
  ["git push origin feat/x", "git subtree push --prefix=lib origin feat/x"],
  ["git push origin main", "git subtree push --prefix=lib origin main"],
  ["git push origin main", "git subtree push -P lib origin main"],
  ["git push origin main", "git subtree push -Plib origin main"],
  ["git push origin main", "git subtree push --prefix lib --squash origin main"],
  ["git push origin main", "git subtree --prefix=lib push origin main"],
  ["git push origin main", "git subtree -P lib push origin main"],
  ["git push origin feat/y", "git subtree push --prefix=lib origin lib-rev:feat/y"],
  ["git push origin", "git subtree push --prefix=lib origin"],
];

const PLACES = ["git -C ../x", "env FOO=1 git", "GIT_TRACE=1 git", "command git", "git --no-pager"];

const verdictOf = async (call, context) => {
  const result = await judge(call, { client: CLIENTS[0], ...context });
  return `${result.decision}:${result.rule}`;
};

const withPush = (value) => ({ permissions: { ...PERMISSIONS, push: value } });
const NEVER = withPush("never");
const ASK = withPush("ask");
const SCOPED = SOLO;

const transports = (pairs) => pairs.map(([, transport]) => transport);

test("send-pack is judged exactly like git push under every authority", async () => {
  for (const [name, context] of [["never", NEVER], ["ask", ASK], ["scoped", SCOPED]]) {
    for (const [push, transport] of SEND_PACK_PAIRS) assert.equal(await verdictOf(transport, context), await verdictOf(push, context), `${name}: ${transport}`);
  }
});

test("http-push and subtree push are judged like git push when push is never or ask", async () => {
  for (const [name, context] of [["never", NEVER], ["ask", ASK]]) {
    for (const [push, transport] of EXTERNAL_PAIRS) assert.equal(await verdictOf(transport, context), await verdictOf(push, context), `${name}: ${transport}`);
  }
});

test("with push set to never every transport is denied by the push lock", async () => {
  const unforced = [...SEND_PACK_PAIRS.slice(0, 9), ...EXTERNAL_PAIRS.slice(0, 3), ...EXTERNAL_PAIRS.slice(4)];
  for (const call of transports(unforced)) assert.equal(await verdictOf(call, NEVER), "deny:lock-push", call);
});

test("with push set to ask every transport asks", async () => {
  const unforced = [...SEND_PACK_PAIRS.slice(0, 9), ...EXTERNAL_PAIRS.slice(0, 3), ...EXTERNAL_PAIRS.slice(4)];
  for (const call of transports(unforced)) assert.equal(await verdictOf(call, ASK), "ask:lock-push", call);
});

test("a transport that forces a ref is denied like a forced push", async () => {
  const forced = ["git send-pack --force origin feat/x", "git send-pack -f origin feat/x", "git send-pack origin +feat/x", `git http-push --force ${URL_REMOTE} feat/x`, "git subtree push --prefix=lib origin +feat/x"];
  for (const call of forced) {
    for (const context of [NEVER, ASK, SCOPED]) assert.equal(await verdictOf(call, context), "deny:force-push", call);
  }
});

test("a transport that redirects the remote program is denied like a redirected push", async () => {
  for (const call of ["git send-pack --receive-pack=/bin/true origin feat/x", "git send-pack --exec=/bin/true origin feat/x"]) {
    for (const context of [NEVER, ASK, SCOPED]) assert.equal(await verdictOf(call, context), "deny:plain-push", call);
  }
});

test("from a leased worktree send-pack to the branch of the lease is allowed and any other branch is not", async () => {
  assert.equal(await verdictOf("git send-pack origin feat/x", SCOPED), "allow:lock-push");
  assert.equal(await verdictOf("git send-pack origin feat/y:feat/x", SCOPED), "allow:lock-push");
  for (const call of ["git send-pack origin main", "git send-pack origin HEAD:main", "git send-pack origin feat/x main", "git send-pack origin feat/x:feat/y", "git send-pack origin :feat/x"]) assert.equal((await verdictOf(call, SCOPED)).split(":")[0], "ask", call);
});

test("from a leased worktree http-push and subtree push are never allowed without asking", async () => {
  for (const call of transports(EXTERNAL_PAIRS).filter((call) => !call.includes("--force"))) assert.equal((await verdictOf(call, SCOPED)).split(":")[0], "ask", call);
});

test("a transport whose target cannot be judged is not allowed from a leased worktree", async () => {
  const unjudged = ["git send-pack origin", "git send-pack --all origin", "git send-pack --mirror origin", "git send-pack --stdin origin", "git send-pack origin refs/tags/v1", "git send-pack origin 'refs/heads/*:refs/heads/*'", `git http-push --all ${URL_REMOTE}`, "git subtree push --prefix=lib origin", "git subtree push --prefix=lib --unknown-flag origin main"];
  for (const call of unjudged) assert.equal((await verdictOf(call, SCOPED)).split(":")[0], "ask", call);
});

test("a transport is read through the options and the wrappers that git push is read through", async () => {
  for (const place of PLACES) {
    for (const [push, transport] of [["push origin feat/x", "send-pack origin feat/x"], [`push ${URL_REMOTE} feat/x`, `http-push ${URL_REMOTE} feat/x`], ["push origin feat/x", "subtree push --prefix=lib origin feat/x"]]) {
      for (const context of [NEVER, ASK]) assert.equal(await verdictOf(`${place} ${transport}`, context), await verdictOf(`${place} ${push}`, context), `${place} ${transport}`);
    }
  }
});

test("a verb that is built by the shell and can be a transport is read as a push", async () => {
  for (const call of ["git http-$X origin main", "git sub$X push --prefix=lib origin main", "git send-$X origin main", "git $X origin main"]) {
    assert.notEqual(await verdictOf(call, NEVER), "allow:null", call);
  }
});

test("the subcommands of subtree that write no remote ref and the receiving side stay open", async () => {
  const open = ["git subtree pull --prefix=lib origin main", "git subtree add --prefix=lib origin main", "git subtree merge --prefix=lib abc1234", "git subtree split --prefix=lib", "git subtree", "git receive-pack /srv/r.git", "git fetch-pack origin", "git http-fetch https://example.test/r.git abc1234"];
  for (const call of open) assert.equal(await verdictOf(call, NEVER), "allow:null", call);
});

test("fast-import writes refs from a stream and is locked like update-ref", async () => {
  for (const call of ["git fast-import", "git fast-import --quiet", "git update-ref refs/heads/x abc1234"]) {
    assert.equal(await verdictOf(call, NEVER), "deny:lock-push", call);
    assert.equal(await verdictOf(call, ASK), "ask:lock-push", call);
  }
  assert.equal((await verdictOf("git fast-import", SCOPED)).split(":")[0], "ask");
});
