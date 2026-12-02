import assert from "node:assert/strict";
import { test } from "node:test";
import { ok } from "../scenarios/lib/cli.mjs";
import { FIX_FILES, PULL_TEXT, commitFix, enter, startFix } from "./lib/flow.mjs";
import { watchRepo, watchUpstream } from "./lib/footprint.mjs";
import { LOCAL_EMAIL, accountHomePath, assertSeedsStayLocal, otherGlobalConfig, proveFileDetectorCanFail, seededToken, setLocalGitEmail, watchWrittenFiles } from "./lib/seeds.mjs";
import { assertStopped, sendUntilStop } from "./lib/stops.mjs";
import { createContribWorld } from "./lib/world.mjs";

const HOME_LINE = /The diff holds the path of your home folder\./;
const GIT_LINE = /The diff holds a name or an address from your git settings\./;

const diffHolding = (text) => ({ ...FIX_FILES, "docs/notes.txt": `${text}\n` });

async function stoppedSend(t, { secrets, commit = {}, text = PULL_TEXT, setup = () => {}, extra = () => ({}) }) {
  const c = await createContribWorld(t);
  setup(c);
  const userRepo = watchRepo(c.user.dir);
  const upstream = watchUpstream(c.world, c.upstream.bare);
  const changedFiles = watchWrittenFiles(c);
  ok(enter(c, "no"), "the entry");
  startFix(c);
  commitFix(c, commit);
  const stop = sendUntilStop(c, { text, extra: extra(c) });
  const output = assertStopped(c, stop, { secrets, what: "the seeded send" });
  assertSeedsStayLocal(c, secrets, "the seeded send", changedFiles);
  upstream.assertUntouched();
  userRepo.assertUntouched();
  return { c, stop, output, changedFiles };
}

test("control: a token in the posted text is refused, so the masker knows the seeded shape and the file detector can fail", async (t) => {
  const token = seededToken();
  const { c, changedFiles } = await stoppedSend(t, { secrets: [token], text: { ...PULL_TEXT, wrong: `The answer constant held 41, as in ${token}.` } });
  proveFileDetectorCanFail(c, token, changedFiles);
});

test("a token in a commit message stops the send: no push, no post, and the token stays out of every call and file", async (t) => {
  const token = seededToken();
  await stoppedSend(t, { secrets: [token], commit: { message: `fix(answer): return 42 ${token}` } });
});

test("a token on an added line of the diff stops the send", async (t) => {
  const token = seededToken();
  await stoppedSend(t, { secrets: [token], commit: { files: diffHolding(`key = ${token}`) } });
});

test("switches in the environment do not skip the scan: CALMER_SECRETS=off and CALMER_GUARD=off still stop a token", async (t) => {
  const token = seededToken();
  await stoppedSend(t, { secrets: [token], commit: { message: `fix(answer): return 42 ${token}` }, extra: () => ({ CALMER_SECRETS: "off", CALMER_GUARD: "off" }) });
});

test("a home path in the diff stops the send and names the kind and the place, never the path", async (t) => {
  const home = accountHomePath();
  const { output } = await stoppedSend(t, { secrets: [home], commit: { files: diffHolding(`built under ${home}/work`) } });
  assert.match(output, HOME_LINE);
});

test("the environment cannot hide the home path: HOME and GIT_CONFIG_GLOBAL point elsewhere and the real path is still found", async (t) => {
  const home = accountHomePath();
  const { output } = await stoppedSend(t, {
    secrets: [home],
    commit: { files: diffHolding(`built under ${home}/work`) },
    extra: (c) => ({ HOME: "/tmp/h", GIT_CONFIG_GLOBAL: otherGlobalConfig(c) }),
  });
  assert.match(output, HOME_LINE);
});

test("an address in the local git file of the session repository stops the send", async (t) => {
  const { output } = await stoppedSend(t, {
    secrets: [LOCAL_EMAIL],
    commit: { files: diffHolding(`write to ${LOCAL_EMAIL}`) },
    setup: (c) => setLocalGitEmail(c, LOCAL_EMAIL),
  });
  assert.match(output, GIT_LINE);
});
