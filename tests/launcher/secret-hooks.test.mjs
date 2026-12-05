import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { REASON_MAX } from "../../plugins/calmer/skills/calmer/scripts/core/launcher-contract.mjs";
import { createOutbound, judgeSecrets } from "../../plugins/calmer/skills/calmer/scripts/clients/secret-hooks.mjs";
import { blockPath } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/allow.mjs";
import { commitFile, makeRepo } from "../secrets/controls/gitfix.mjs";
import { MASKED, SEED } from "../seams/lib/masker.mjs";
import { contextualMasker, hookEnv } from "./lib/secret-env.mjs";

const comment = (body) => ({ class: "pr-comment", id: "gh-pr-comment", text: `gh pr comment 5 --body "${body}"`, tiers: [1, 2] });
const noToken = (answer) => !JSON.stringify(answer).includes(SEED) && !JSON.stringify(answer).includes("SEEDED");

test("the outbound guard denies a seeded token, allows clean text and names no part of the value", async () => {
  const { ports } = hookEnv();
  const outbound = createOutbound({ client: "claude", ports });
  const denied = await outbound(comment(`see ${SEED}`));
  assert.equal(denied.kind, "anchored");
  assert.ok(noToken(denied) && denied.reason.length <= REASON_MAX);
  assert.deepEqual(await outbound({ class: "local", id: "gh-pr-view", text: "gh pr view 5", tiers: [1, 2] }), { kind: "clean" });
});

test("an MCP input is scanned for a token", async () => {
  const { ports } = hookEnv();
  const outbound = createOutbound({ client: "claude", ports });
  assert.equal((await outbound({ class: "mcp", id: "mcp", name: "mcp__x__y", fields: { body: SEED }, tiers: [1, 2] })).kind, "anchored");
  assert.equal((await outbound({ class: "mcp", id: "mcp", name: "mcp__x__y", fields: { body: "plain" }, tiers: [1, 2] })).kind, "clean");
});

test("a masker that cannot be built is an error of the verdict function, which the engine turns into a deny", async () => {
  const { home, ports } = hookEnv();
  const broken = { ...ports, home, get masker() { throw new Error("no dataset"); } };
  const outbound = createOutbound({ client: "claude", ports: broken });
  assert.equal(typeof outbound, "function");
  await assert.rejects(outbound(comment("plain")), /no dataset/);
});

test("a contextual hit asks on Claude and on OMP with a screen, and denies on OMP without one and on Codex with a saved record", async () => {
  const text = comment("password hunter2hunter2");
  const asked = (client, hasUI) => createOutbound({ client, ports: { ...hookEnv({ masker: contextualMasker }).ports, hasUI } })(text);
  assert.equal((await asked("claude", false)).kind, "contextual");
  assert.equal((await asked("omp", true)).kind, "contextual");
  assert.equal((await asked("omp", false)).kind, "anchored");
  const env = hookEnv({ masker: contextualMasker });
  const codex = await createOutbound({ client: "codex", ports: env.ports })(text);
  assert.equal(codex.kind, "anchored");
  const id = /calmer secrets allow ([0-9a-f]+)/.exec(codex.reason)?.[1];
  assert.ok(id !== undefined && existsSync(blockPath(env.home, id)), "the block record exists before the answer");
});

test("without a Calmer home there is no outbound function, no judgement and no masking", async () => {
  const { ports, call } = hookEnv({ home: null });
  assert.equal(createOutbound({ client: "claude", ports }), undefined);
  assert.equal(await judgeSecrets({ client: "claude", payload: {}, call: call({ text: `echo ${MASKED} > a` }), ports }), null);
});

test("a read-then-write-back is denied and the reason holds a count and no token", async () => {
  const { ports, call, cwd } = hookEnv();
  const file = join(cwd, "app.env");
  writeFileSync(file, `KEY=${SEED}\n`);
  const found = await judgeSecrets({ client: "claude", payload: { tool_input: { file_path: file, content: `KEY=${MASKED}\n` } }, call: call({ tool: "Write", kind: "file", paths: [file] }), ports });
  assert.equal(found.d, "deny");
  assert.match(found.r, /adds 1 Calmer mask token/);
  assert.ok(!found.r.includes(MASKED) && found.r.length <= REASON_MAX);
});

test("an edit of a file that already holds a token passes, and so does an edit that keeps a token of its old text", async () => {
  const { ports, call, cwd } = hookEnv();
  const file = join(cwd, "fixture.txt");
  writeFileSync(file, `first\nKEY=${MASKED}\nlast\n`);
  const judge = (tool_input) => judgeSecrets({ client: "claude", payload: { tool_input }, call: call({ tool: "Edit", kind: "file", paths: [file] }), ports });
  assert.equal(await judge({ file_path: file, old_string: "first", new_string: "second" }), null);
  assert.equal(await judge({ file_path: file, old_string: "last", new_string: `last ${MASKED}` }), null);
  assert.equal(await judge({ file_path: file, old_string: `KEY=${MASKED}`, new_string: `KEY=${MASKED} # kept` }), null);
  assert.equal((await judge({ file_path: file, old_string: "last", new_string: "last ghp_****...(12)" })).d, "deny");
});

test("a MultiEdit that adds a new token is denied and one that adds none passes", async () => {
  const { ports, call, cwd } = hookEnv();
  const file = join(cwd, "m.txt");
  writeFileSync(file, "a\nb\n");
  const judge = (edits) => judgeSecrets({ client: "claude", payload: { tool_input: { file_path: file, edits } }, call: call({ tool: "MultiEdit", kind: "file", paths: [file] }), ports });
  assert.equal(await judge([{ old_string: "a", new_string: "c" }]), null);
  assert.equal((await judge([{ old_string: "a", new_string: "c" }, { old_string: "b", new_string: MASKED }])).d, "deny");
});

test("a Write of a new file that holds a token asks, and Codex and OMP without a screen deny it", async () => {
  const { ports, call, cwd } = hookEnv();
  const file = join(cwd, "fresh.txt");
  const judge = (client, hasUI) => judgeSecrets({ client, payload: { tool_input: { file_path: file, content: `x ${MASKED}` } }, call: call({ tool: "Write", kind: "file", paths: [file], hasUI }), ports });
  assert.equal((await judge("claude", null)).d, "ask");
  assert.equal((await judge("omp", true)).d, "ask");
  assert.equal((await judge("omp", false)).d, "deny");
  assert.equal((await judge("codex", null)).d, "deny");
});

test("a Claude ask becomes a deny with the terminal instruction when a mode cannot show it (R1-01)", async () => {
  const { ports, call, cwd } = hookEnv();
  const file = join(cwd, "auto.txt");
  const judgeFile = (mode) => judgeSecrets({ client: "claude", payload: { tool_input: { file_path: file, content: `x ${MASKED}` } }, call: call({ tool: "Write", kind: "file", paths: [file], mode }), ports });
  assert.equal((await judgeFile(null)).d, "ask");
  for (const mode of ["acceptEdits", "bypassPermissions"]) {
    const found = await judgeFile(mode);
    assert.equal(found.d, "deny", mode);
    assert.match(found.r, /needs your yes/);
    assert.ok(!found.r.includes(MASKED) && found.r.length <= REASON_MAX, mode);
  }
  const judgeShell = (mode) => judgeSecrets({ client: "claude", payload: {}, call: call({ text: `sed -i 's/a/${MASKED}/' notes.txt`, mode }), ports });
  assert.equal((await judgeShell(null)).d, "ask");
  assert.equal((await judgeShell("bypassPermissions")).d, "deny");
});

test("a shell write that holds a token asks, and a command with no write form or no token makes no decision", async () => {
  const { ports, call } = hookEnv();
  const judge = (text) => judgeSecrets({ client: "claude", payload: {}, call: call({ text }), ports });
  assert.equal((await judge(`echo ${MASKED} > out.txt`)).d, "ask");
  assert.equal((await judge(`printf '%s' ${MASKED} | tee out.txt`)).d, "ask");
  assert.equal(await judge(`echo ${MASKED}`), null);
  assert.equal(await judge("echo plain > out.txt"), null);
});

test("a call that is neither a file write nor a shell command makes no decision", async () => {
  const { ports, call } = hookEnv();
  for (const extra of [{ kind: "read", tool: "Read" }, { kind: "mcp", tool: "mcp__a__b", name: "mcp__a__b", fields: { body: MASKED } }, { kind: "other", tool: "X" }]) {
    assert.equal(await judgeSecrets({ client: "claude", payload: { tool_input: { content: MASKED } }, call: call(extra), ports }), null, extra.kind);
  }
});

test("a push with no secret makes no decision and a push with a seeded token is denied with a saved record", async () => {
  const { ports, call, home } = hookEnv();
  const { work } = makeRepo();
  commitFile(work, "a.txt", "nothing secret\n");
  const judge = (text) => judgeSecrets({ client: "claude", payload: {}, call: call({ text, cwd: work }), ports });
  assert.equal(await judge("git push origin main"), null);
  commitFile(work, "src/config.txt", `one\ntoken ${SEED}\n`);
  const found = await judge("git push origin main");
  assert.equal(found.d, "deny");
  assert.ok(noToken(found));
  assert.match(found.r, /line 2/);
  const id = /calmer secrets allow ([0-9a-f]+)/.exec(found.r)?.[1];
  assert.ok(id !== undefined && existsSync(blockPath(home, id)));
});

test("a push that the deadline cuts is denied with a record and the scan id, on every client", async () => {
  const { work } = makeRepo();
  commitFile(work, "a.txt", "x\n");
  for (const client of ["claude", "codex", "omp"]) {
    const { ports, call } = hookEnv({ deadlineMs: -1 });
    const found = await judgeSecrets({ client, payload: {}, call: call({ text: "git push origin main", cwd: work }), ports });
    assert.equal(found.d, "deny", client);
    assert.match(found.r, /calmer secrets scan [0-9a-f]+/, client);
  }
});

test("commands that are not a push and a push outside a repository run no push scan", async () => {
  const { ports, call, cwd } = hookEnv();
  for (const text of ["git status", "git log --oneline", "git commit -m x", "echo git push"]) assert.equal(await judgeSecrets({ client: "claude", payload: {}, call: call({ text }), ports }), null, text);
  assert.equal(await judgeSecrets({ client: "claude", payload: {}, call: call({ text: "git push", cwd }), ports }), null);
});

test("the push verb is found behind -C and -c options and a command that only names the remote is not a push", async () => {
  const { ports, call, cwd } = hookEnv();
  const { work } = makeRepo();
  commitFile(work, "src/config.txt", `token ${SEED}\n`);
  const judge = (text) => judgeSecrets({ client: "claude", payload: {}, call: call({ text, cwd: work }), ports });
  assert.equal((await judge("git -c core.pager=cat push origin main")).d, "deny");
  assert.equal((await judge("git --no-pager push origin main")).d, "deny");
  assert.equal(await judge("git fetch origin"), null);
  assert.equal(await judge("git remote add origin2 x"), null);
  const aimed = await judgeSecrets({ client: "claude", payload: {}, call: call({ text: `git -C ${work} push origin main`, cwd }), ports });
  assert.equal(aimed.d, "deny");
});

test("the outbound guard runs the extra check of its ports, and none without one", async () => {
  const { ports } = hookEnv();
  const request = comment("private-name");
  assert.deepEqual(await createOutbound({ client: "claude", ports })(request), { kind: "clean" });
  const seen = [];
  const extraCheck = async (given) => (seen.push(given.words), { denied: true, reason: "a private string" });
  assert.deepEqual(await createOutbound({ client: "claude", ports: { ...ports, extraCheck } })(request), { kind: "anchored", reason: "a private string" });
  assert.deepEqual(seen, [["gh", "pr", "comment", "5", "--body", "private-name"]]);
  assert.equal((await createOutbound({ client: "claude", ports: { ...ports, extraCheck: "not a function" } })(request)).kind, "clean");
});
