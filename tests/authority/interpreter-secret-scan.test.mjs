import assert from "node:assert/strict";
import { test } from "node:test";
import { decideSecretsOnly } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide.mjs";
import { contextOf } from "./lib/decide-kit.mjs";
import { CLIENTS, asked, outboundOf } from "./lib/send-kit.mjs";

const PROGRAM = "import os\nprint(os.getcwd())";
const ALLOWED = { decision: "allow", reason: "", rule: null, findings: [] };

async function judge(text, { client = CLIENTS[0], verdict, extra = {} } = {}) {
  const outbound = outboundOf(verdict);
  const result = await decideSecretsOnly(text, contextOf({ client: client.client, cap: client.cap, outbound, ...extra }));
  return { result, requests: outbound.requests };
}

const script = (text) => ({ ports: { cwd: "/work/repo", readGitAliases: () => "", readGhAliases: () => "", readScript: () => ({ kind: "file", text }) } });

test("the text of an interpreter call is asked about once, with its program text and no shell words", async () => {
  for (const text of [`python3 -c '${PROGRAM}'`, `python3 - <<'EOF'\n${PROGRAM}\nEOF`]) {
    const { result, requests } = await judge(text, { verdict: { kind: "clean" } });
    assert.deepEqual(result, ALLOWED, text);
    assert.deepEqual(asked(requests), [{ class: "mcp", id: "mcp" }], text);
    assert.equal(requests[0].name, "interpreter-text", text);
    assert.deepEqual(requests[0].fields, { text: PROGRAM }, text);
  }
});

test("the text of a script file that an interpreter runs is asked about, and a shell script is not", async () => {
  const python = await judge("python3 send.py", { verdict: { kind: "clean" }, extra: script(PROGRAM) });
  assert.deepEqual(python.requests.map((request) => request.fields), [{ text: PROGRAM }]);
  const shell = await judge("sh send.sh", { verdict: { kind: "clean" }, extra: script("echo hi\n") });
  assert.deepEqual(shell.requests, []);
});

test("an anchored verdict on interpreter text is a secret deny on every client, a contextual one asks where the client can ask", async () => {
  const [claude, codex, ompScreen, ompNoScreen] = CLIENTS;
  for (const client of CLIENTS) {
    const { result } = await judge(`python3 -c '${PROGRAM}'`, { client, verdict: { kind: "anchored" } });
    assert.deepEqual([result.decision, result.rule], ["deny", "send-secret"], client.name);
  }
  for (const client of [claude, ompScreen]) assert.deepEqual((await judge(`python3 -c '${PROGRAM}'`, { client, verdict: { kind: "contextual" } })).result.decision, "ask", client.name);
  for (const client of [codex, ompNoScreen]) assert.deepEqual((await judge(`python3 -c '${PROGRAM}'`, { client, verdict: { kind: "contextual" } })).result.decision, "deny", client.name);
});

test("an interpreter text that the scan cannot check is denied as a send that cannot be checked", async () => {
  for (const verdict of [{ kind: "error" }, () => { throw new Error("broke"); }]) {
    const { result } = await judge(`node -e '${PROGRAM}'`, { verdict });
    assert.deepEqual([result.decision, result.rule], ["deny", "send-cannot-check"]);
  }
  assert.equal((await judge(`node -e '${PROGRAM}'`, { verdict: { kind: "too-large" } })).result.rule, "send-too-large");
});

test("a call that no interpreter runs is not asked about as interpreter text", async () => {
  for (const text of ["echo hi", "git status", "ls -l"]) assert.deepEqual((await judge(text, { verdict: { kind: "anchored" } })).requests, [], text);
});
