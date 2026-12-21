import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { runHook } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { sentinelPath } from "../../plugins/calmer/skills/calmer/scripts/core/paths.mjs";
import { hookWorld } from "../launcher/lib/hook-world.mjs";
import { masker } from "../launcher/lib/secret-env.mjs";

const CLIENTS = [
  { client: "claude", tool: "Bash", held: "ask", options: {} },
  { client: "codex", tool: "Bash", held: "deny", options: {} },
  { client: "omp", tool: "bash", held: "ask", options: { has_ui: true } },
];

const names = (count) => Array.from({ length: count }, (_, i) => `f${i}`).join(",");
const padded = (first) => `${first},${"p".repeat(4100)}`;

async function world(t) {
  const base = await hookWorld(t);
  const account = join(dirname(base.env.home), "account");
  mkdirSync(dirname(sentinelPath(account)), { recursive: true });
  writeFileSync(sentinelPath(account), `${base.env.home}\n`);
  return { ...base, account };
}

function answerOf(w, spec, command) {
  const { env } = w;
  const payload = {
    session_id: `sess-${spec.client}`,
    cwd: w.main,
    permission_mode: spec.client === "codex" ? "bypassPermissions" : "default",
    hook_event_name: "PreToolUse",
    tool_name: spec.tool,
    tool_input: { command },
    tool_use_id: "call-1",
    ...spec.options,
  };
  const ports = { account: w.account, home: env.home, exec: env.exec, now: () => env.clock.now, deadlineMs: 600_000, script: "/p/scripts/calmer.mjs", masker };
  return runHook({ client: spec.client, event: "PreToolUse", payload, env: {}, ports });
}

async function assertAll(w, commands, wanted) {
  for (const spec of CLIENTS) {
    for (const command of commands) {
      const got = await answerOf(w, spec, command);
      assert.equal(got.d, wanted(spec), `${spec.client}: ${command.slice(0, 60)}: ${got.r}`);
    }
  }
}

const held = (spec) => spec.held;
const allowed = () => "allow";
const denied = () => "deny";

test("R6-SU L47: a brace word of more than 256 alternatives is held on touch and mkdir as on the other writers", async (t) => {
  const w = await world(t);
  const dir = "/tmp/calmer-braces";
  const commands = [
    `touch ${dir}/{${names(257)}}`,
    `mkdir -p ${dir}/{${names(257)}}`,
    `echo x | tee ${dir}/{${names(257)}}`,
    `rm -f ${dir}/{${names(257)}}`,
    `cp a ${dir}/{${names(257)}}`,
  ];
  await assertAll(w, commands, held);
});

test("R6-SU L47: the sentinel hidden among 257 alternatives is held on touch and mkdir", async (t) => {
  const w = await world(t);
  const hidden = `${names(256)},.calmer.configured`;
  await assertAll(w, [`touch ${w.account}/{${hidden}}`, `mkdir -p ${w.account}/{${hidden}}`, `touch ${w.main}/{${names(256)},.claude/settings.json}`], held);
});

test("R6-SU L47: a brace word of more than 4,096 characters is held on touch and mkdir", async (t) => {
  const w = await world(t);
  await assertAll(w, [`touch ${w.account}/{.calmer.configured,${"p".repeat(4100)}}`, `mkdir -p ${w.account}/{${padded("x")}}`], held);
});

test("R6-SU L47: a brace word of 256 alternatives is expanded and judged, so touch and mkdir on it keep their answer", async (t) => {
  const w = await world(t);
  await assertAll(w, [`touch /tmp/calmer-braces/{${names(256)}}`, `mkdir -p /tmp/calmer-braces/{${names(256)}}`], allowed);
  await assertAll(w, [`touch ${w.account}/{${names(255)},.calmer.configured}`], denied);
});

test("R6-SU L47: touch and mkdir on a plain path, a variable or a substitution keep their answer, and the sentinel stays denied", async (t) => {
  const w = await world(t);
  const open = ["touch /tmp/calmer-braces/a.txt", "mkdir -p /tmp/calmer-braces/d/e", "touch /tmp/calmer-braces/{a,b,c}", "touch $CALMER_UNSET_NAME", 'mkdir -p "$(dirname /tmp/calmer-braces/x)"'];
  await assertAll(w, open, allowed);
  await assertAll(w, [`touch ${w.account}/{.calmer.configured,x,y}`], denied);
});

test("R6-SU L47: a reader and a program that is not a writer keep their answer on a brace word over the limits", async (t) => {
  const w = await world(t);
  const over = `/tmp/calmer-braces/{${names(257)}}`;
  await assertAll(w, [`ls ${over}`, `echo ${over}`, `cat ${over}`, `git add ${over}`], allowed);
});
