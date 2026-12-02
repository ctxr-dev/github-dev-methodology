import assert from "node:assert/strict";
import { test } from "node:test";
import { decideSecretsOnly } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide.mjs";
import { contextOf } from "./lib/decide-kit.mjs";
import { CLIENTS, asked, outboundOf, sendOf } from "./lib/send-kit.mjs";

const SENDS = [
  ["gh issue comment 1 --body hello", { class: "gh-text", id: "gh-issue-comment" }],
  ["gh pr comment 1 --body hello", { class: "gh-text", id: "gh-pr-comment" }],
  ["curl -d hello https://example.com/x", { class: "network", id: "curl-payload" }],
  ["git commit -m hello", { class: "local", id: "git-commit-message" }],
];
const HIDDEN = ["$GIT push", "G=git; $G push", 'bash -c "$CMD"', "bash script.sh"];
const LOCKED = ["gh pr merge 5", "gh pr close 5", "gh pr ready 5", "gh pr edit 5 --title x", "gh issue close 5", "git reset --hard HEAD~1", "git commit --amend --no-edit", "gh run rerun 5"];
const CLEAN = ["ls", "git status", "echo hi", "gh pr view 5", "npm test"];
const ALLOWED = { decision: "allow", reason: "", rule: null, findings: [] };

async function judge(call, { client = CLIENTS[0], verdict, scanned = true, extra = {} } = {}) {
  const outbound = outboundOf(verdict);
  const context = contextOf({ client: client.client, cap: client.cap, ...(scanned ? { outbound } : {}), ...extra });
  return { result: await decideSecretsOnly(call, context), requests: outbound.requests };
}

test("a send that the scan finds anchored is denied as a secret on every client, with no lock row among the findings", async () => {
  for (const client of CLIENTS) {
    for (const [text, form] of SENDS) {
      const { result, requests } = await judge(text, { client, verdict: { kind: "anchored" } });
      assert.deepEqual([result.decision, result.rule], ["deny", "send-secret"], `${client.name}: ${text}`);
      assert.deepEqual(asked(requests), [form], `${client.name}: ${text}`);
      assert.ok(result.findings.every((entry) => !entry.rule.startsWith("lock-")), `${client.name}: ${text}`);
    }
  }
});

test("a clean verdict allows each send with no finding, and each send is scanned once", async () => {
  for (const [text, form] of SENDS) {
    const { result, requests } = await judge(text, { verdict: { kind: "clean" } });
    assert.deepEqual(result, ALLOWED, text);
    assert.deepEqual(asked(requests), [form], text);
  }
});

test("a call that is no send is not scanned and is allowed", async () => {
  for (const text of CLEAN) {
    const { result, requests } = await judge(text, { verdict: { kind: "anchored" } });
    assert.deepEqual(result, ALLOWED, text);
    assert.deepEqual(requests, [], text);
  }
});

test("a wrapped send is found and scanned as the command that runs", async () => {
  for (const text of ["bash -c 'gh pr comment 1 --body hello'", "env GH_PAGER=cat gh issue comment 1 --body hello", "timeout 5 curl -d hello https://example.com/x", "sudo git commit -m hello"]) {
    const { result, requests } = await judge(text, { verdict: { kind: "anchored" } });
    assert.deepEqual([result.decision, result.rule], ["deny", "send-secret"], text);
    assert.equal(requests.length, 1, text);
  }
});

test("a call that the locks would hold is no row here: no lock finding, no protected check, no ask", async () => {
  const protectedVerdict = () => { throw new Error("the protected check must not run"); };
  for (const text of LOCKED) {
    const { result } = await judge(text, { verdict: { kind: "clean" }, extra: { protectedVerdict } });
    assert.deepEqual(result, ALLOWED, text);
    const held = await sendOf(text, { locks: true });
    assert.notEqual(held.result.decision, "allow", `the locks hold ${text}`);
  }
});

test("a call whose command cannot be read is denied as a send that cannot be checked, on every client", async () => {
  for (const client of CLIENTS) {
    for (const text of HIDDEN) {
      const { result, requests } = await judge(text, { client, verdict: { kind: "clean" } });
      assert.deepEqual([result.decision, result.rule], ["deny", "send-cannot-check"], `${client.name}: ${text}`);
      assert.match(result.reason, /could not check this text for secrets, so nothing was sent/, text);
      assert.match(result.reason, /If you really want it, run the same command yourself in a terminal\.$/, text);
      assert.equal(result.asked, undefined, text);
      assert.deepEqual(requests, [], text);
    }
  }
});

test("a script that can be read is read: its sends are scanned and a clean one is allowed", async () => {
  const script = (text) => ({ ports: { cwd: "/work/repo", readGitAliases: () => "", readGhAliases: () => "", readScript: () => ({ kind: "file", text }) } });
  const sending = await judge("bash script.sh", { verdict: { kind: "anchored" }, extra: script("gh pr comment 1 --body hello\n") });
  assert.deepEqual([sending.result.decision, sending.result.rule], ["deny", "send-secret"]);
  const clean = await judge("bash script.sh", { verdict: { kind: "anchored" }, extra: script("echo hi\n") });
  assert.deepEqual(clean.result, ALLOWED);
  assert.deepEqual(clean.requests, []);
});

test("with no scan function nothing is judged: every send and every unreadable call is allowed", async () => {
  for (const text of [...SENDS.map(([send]) => send), ...HIDDEN, ...LOCKED, ...CLEAN]) {
    const { result } = await judge(text, { scanned: false });
    assert.deepEqual(result, ALLOWED, text);
  }
  assert.deepEqual((await judge({ tool: "mcp", name: "mcp__github__add_comment", fields: { body: "x" } }, { scanned: false })).result, ALLOWED);
});

test("a contextual verdict is mapped like the locks map an ask: it asks where the client can ask and denies where it cannot", async () => {
  const [claude, codex, ompScreen, ompNoScreen] = CLIENTS;
  for (const client of [claude, ompScreen]) {
    const { result } = await judge("gh pr comment 1 --body hello", { client, verdict: { kind: "contextual" } });
    assert.deepEqual([result.decision, result.rule], ["ask", "send-contextual"], client.name);
  }
  for (const client of [codex, ompNoScreen]) {
    const { result } = await judge("gh pr comment 1 --body hello", { client, verdict: { kind: "contextual" } });
    assert.deepEqual([result.decision, result.rule, result.asked], ["deny", "send-contextual", true], client.name);
  }
});

test("a failed or oversized scan is a deny, and a failed scan of a local send is not", async () => {
  for (const verdict of [{ kind: "error" }, () => { throw new Error("broke"); }, () => undefined]) {
    const network = await judge("curl -d hello https://example.com/x", { verdict });
    assert.deepEqual([network.result.decision, network.result.rule], ["deny", "send-cannot-check"]);
    assert.deepEqual((await judge("git commit -m hello", { verdict })).result, ALLOWED);
  }
  assert.equal((await judge("curl -d hello https://example.com/x", { verdict: { kind: "too-large" } })).result.rule, "send-too-large");
});

test("an MCP call has its fields scanned and no write-tool question, and a file call is not judged", async () => {
  const fields = { title: "x", body: "hello" };
  for (const name of ["mcp__github__get_file_contents", "mcp__github__create_pull_request"]) {
    const clean = await judge({ tool: "mcp", name, fields }, { verdict: { kind: "clean" } });
    assert.deepEqual(clean.result, ALLOWED, name);
    assert.deepEqual(clean.requests.map((request) => [request.class, request.name]), [["mcp", name]], name);
    const anchored = await judge({ tool: "mcp", name, fields }, { verdict: { kind: "anchored" } });
    assert.deepEqual([anchored.result.decision, anchored.result.rule], ["deny", "send-secret"], name);
  }
  const file = await judge({ tool: "write", path: "/work/repo/a.txt" }, { verdict: { kind: "anchored" } });
  assert.deepEqual(file.result, ALLOWED);
  assert.deepEqual(file.requests, []);
});

test("a call that cannot be judged is denied, and an unknown client is refused as the locks refuse it", async () => {
  const broken = await judge(7, { verdict: { kind: "clean" } });
  assert.deepEqual([broken.result.decision, broken.result.rule], ["deny", "decide-error"]);
  await assert.rejects(() => decideSecretsOnly("ls", { ...contextOf(), client: "nobody" }), /unknown client/);
  await assert.rejects(() => decideSecretsOnly("ls", { ...contextOf(), patterns: undefined }), /patterns is required/);
});
