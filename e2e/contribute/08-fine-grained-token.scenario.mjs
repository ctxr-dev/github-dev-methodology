import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ok } from "../scenarios/lib/cli.mjs";
import { callsTo, writeNames } from "./lib/calls.mjs";
import { watchRepo, watchUpstream } from "./lib/footprint.mjs";
import { applyPreview, commitFix, enter, previewPull, startFix } from "./lib/flow.mjs";
import { TOKENS } from "./lib/gh-token.mjs";
import { BRANCH, KEY, LOGIN, UPSTREAM_SLUG, createContribWorld } from "./lib/world.mjs";

test("a fine-grained token gets a prefilled compare URL after the push and no pull request call", async (t) => {
  const c = await createContribWorld(t, { token: "fine" });
  const userRepo = watchRepo(c.user.dir);
  const upstream = watchUpstream(c.world, c.upstream.bare);

  const entry = ok(enter(c, "no"), "the entry with a fine-grained token");
  assert.match(entry.stdout, /fine-grained token/);
  assert.match(entry.stdout, /Fix and send/);
  startFix(c);
  const head = commitFix(c);
  const { result, id } = previewPull(c);
  assert.deepEqual(writeNames(c.world), [], "the preview wrote something");

  const applied = ok(applyPreview(c, id), "contribute send --apply with a fine-grained token");
  assert.match(applied.stdout, /calmer: GitHub did not let this token open the pull request, so open it yourself: https:\/\/github\.com\/ctxr-dev\/calmer\/compare\//);
  assert.match(applied.stdout, /the text is already in that address/);
  const printed = /open it yourself: (\S+)/.exec(applied.stdout)[1];
  const url = new URL(printed);
  assert.equal(`${url.origin}${url.pathname}`, `https://github.com/${UPSTREAM_SLUG}/compare/main...${LOGIN}:${BRANCH}`);
  assert.equal(url.searchParams.get("expand"), "1");
  assert.equal(url.searchParams.get("title"), "fix(answer): return the right answer");
  assert.match(url.searchParams.get("body"), /## What was wrong/);

  assert.deepEqual(writeNames(c.world), ["POST /repos/ctxr-dev/calmer/forks"]);
  assert.deepEqual(callsTo(c.world, /\/pulls/).map((call) => `${call.method} ${call.path}`), [], "a pull request call ran with a fine-grained token");
  const pushed = c.world.gitOk(["ls-remote", c.fork.path]).split("\n").filter(Boolean);
  assert.deepEqual(pushed, [`${head}\trefs/heads/${BRANCH}`], "the fork holds more than the one pushed branch");

  const recordText = readFileSync(join(c.world.home, "contrib", KEY, "record.json"), "utf8");
  const record = JSON.parse(recordText);
  assert.deepEqual({ state: record.state, pull: record.pull, url: record.url }, { state: "handoff", pull: null, url: printed });

  const seen = [entry, result, applied].map((one) => `${one.stdout}${one.stderr}`).join("\n") + recordText;
  assert.equal(seen.includes(TOKENS.fine), false, "the fine-grained token appears in an output or in the record");
  assert.doesNotMatch(seen, /github_pat_/);
  upstream.assertUntouched();
  userRepo.assertUntouched();
});
