import assert from "node:assert/strict";
import { readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { test } from "node:test";
import { runHook } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { STATE_VERSION } from "../../plugins/calmer/skills/calmer/scripts/core/drift/state.mjs";
import { driftStatePath } from "../../plugins/calmer/skills/calmer/scripts/core/drift/store.mjs";
import { githubRows } from "../../plugins/calmer/skills/calmer/scripts/providers/github/contracts/index.mjs";
import { tmpDir } from "../seams/lib/tmp.mjs";
import { BOT_PULL, homeWithMerge, passingState, recordingHost, seedDriftState } from "./lib/scoped-home.mjs";

const MERGE = "gh pr merge 5 --squash --match-head-commit abc1234def";
const NOW = "2026-12-01T00:00:00.000Z";

const groupOf = (surface, rows, status = "open") => ({ surface, observed: "1.0.0", last_ok: null, status, first_seen: NOW, last_seen: NOW, seen: 1, rows, report_path: null });
const finding = (severity) => ({ severity, cause: "changed", detail: "", output: null });
const stateWith = (groups) => ({ ...passingState(), groups });
const brokenClaude = (status) => stateWith({ "claude@1.0.0": groupOf("claude", { "claude.version": finding("broken") }, status) });

async function merge(t, { authority = "scoped", seed = undefined, client = "claude", providers = [recordingHost(BOT_PULL).entry], raw = undefined, missing = false }) {
  const home = await homeWithMerge(tmpDir(t, "drift-cap-"), authority);
  if (seed !== undefined) await seedDriftState(home, seed);
  if (raw !== undefined) writeFileSync(driftStatePath(home), raw);
  if (missing) rmSync(driftStatePath(home));
  const ports = { account: home, home, identity: { host: "github.com", owner: "o", repo: "r" }, providers, now: Date.now, script: "/p/scripts/calmer.mjs" };
  const answer = await runHook({ client, event: "PreToolUse", payload: { tool_name: "Bash", tool_input: { command: MERGE }, cwd: home }, env: {}, ports });
  return { answer, home };
}

test("a scoped merge that holds is allowed while no lock row is broken", async (t) => {
  assert.equal((await merge(t, {})).answer.d, "allow");
});

test("a broken lock row of the client caps a scoped merge to ask, and a dismissed or reported group still caps", async (t) => {
  for (const status of ["open", "reported", "dismissed"]) assert.equal((await merge(t, { seed: brokenClaude(status) })).answer.d, "ask", status);
});

test("a resolved group, a warning and a broken row of another client lower nothing", async (t) => {
  assert.equal((await merge(t, { seed: brokenClaude("resolved") })).answer.d, "allow");
  assert.equal((await merge(t, { seed: stateWith({ "claude@1.0.0": groupOf("claude", { "claude.version": finding("warn") }) }) })).answer.d, "allow");
  assert.equal((await merge(t, { client: "codex", seed: brokenClaude("open") })).answer.d, "allow");
});

test("the cap only lowers: ask stays ask and never stays a deny", async (t) => {
  assert.equal((await merge(t, { authority: "ask", seed: brokenClaude("open") })).answer.d, "ask");
  assert.equal((await merge(t, { authority: "never", seed: brokenClaude("open") })).answer.d, "deny");
});

test("a broken row of a GitHub lock row, which comes from the provider, caps every client", async (t) => {
  const host = recordingHost(BOT_PULL);
  const providers = [{ ...host.entry, create: (options) => ({ ...host.entry.create(options), contracts: () => githubRows() }) }];
  const seed = stateWith({ "github@api": groupOf("github", { "github.rest-versions": finding("broken") }) });
  assert.equal((await merge(t, { seed, providers })).answer.d, "ask");
  assert.equal((await merge(t, { seed, providers, client: "codex" })).answer.d, "deny");
});

test("a missing, a corrupt and a newer cap file make a scoped merge ask, and the hook leaves the file as it found it", async (t) => {
  const missing = await merge(t, { missing: true });
  assert.equal(missing.answer.d, "ask");
  assert.equal(readdirSync(dirname(driftStatePath(missing.home))).includes("drift.json"), false);
  const corruptText = "{not json";
  const corrupt = await merge(t, { raw: corruptText });
  assert.equal(corrupt.answer.d, "ask");
  assert.equal(readFileSync(driftStatePath(corrupt.home), "utf8"), corruptText);
  assert.deepEqual(readdirSync(dirname(driftStatePath(corrupt.home))).filter((name) => name.startsWith("drift.json")), ["drift.json"]);
  const newerText = JSON.stringify({ v: STATE_VERSION + 1 });
  const newer = await merge(t, { raw: newerText });
  assert.equal(newer.answer.d, "ask");
  assert.equal(readFileSync(driftStatePath(newer.home), "utf8"), newerText);
});
