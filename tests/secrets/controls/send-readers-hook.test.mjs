import assert from "node:assert/strict";
import { test } from "node:test";
import { runHook } from "../../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { hookWorld } from "../../launcher/lib/hook-world.mjs";
import { masker } from "../../launcher/lib/secret-env.mjs";
import { SEED } from "../../seams/lib/masker.mjs";
import { CLEAN_FORMS, EQUALS_FORMS, IMAGE_PUSH_FORMS, NETWORK_REDIRECT_FORMS, NETWORK_SESSION_FORMS, NOT_A_SEND, PUBLISH_FORMS, SENDER_FORMS } from "./send-readers-forms.mjs";

const SHELLS = { claude: { tool: "Bash", mode: "default" }, codex: { tool: "Bash", mode: "bypassPermissions" }, omp: { tool: "bash", mode: "default" } };
const ruleOf = (answer) => /^([a-z0-9-]+):/.exec(answer.r ?? "")?.[1] ?? null;

function judgeOn(world, client, command) {
  const shell = SHELLS[client];
  const payload = { session_id: "sess-1", cwd: world.worktree, permission_mode: shell.mode, hook_event_name: "PreToolUse", tool_name: shell.tool, tool_input: { command }, tool_use_id: "call-1" };
  const ports = { account: world.env.home, home: world.env.home, exec: world.env.exec, now: () => world.env.clock.now, deadlineMs: 600_000, script: "/p/scripts/calmer.mjs", masker };
  return runHook({ client, event: "PreToolUse", payload, env: {}, ports });
}

async function assertDenied(t, commands, rules = ["send-secret"]) {
  const world = await hookWorld(t);
  for (const client of Object.keys(SHELLS)) {
    for (const command of commands) {
      const answer = await judgeOn(world, client, command);
      assert.equal(answer.d, "deny", `${client}: ${command}: ${answer.r}`);
      assert.ok(rules.includes(ruleOf(answer)), `${client}: ${command}: ${answer.r}`);
      assert.ok(!String(answer.r).includes(SEED), `${client}: ${command}`);
      assert.ok(!/could not read|cannot check/.test(String(answer.r)), `${client}: ${command}: the call was not read: ${answer.r}`);
    }
  }
}

test("R5-SE-2: a token in any spelling of a publish call, an abbreviated verb, a global option or a toolchain before the verb, or an option the table does not know, is read and denied as a secret on Claude, Codex and OMP", async (t) => {
  await assertDenied(t, PUBLISH_FORMS);
});

test("R5-SE-2: a token in a docker or podman push is denied on every client, by the send scan or by the push lock that comes first", async (t) => {
  await assertDenied(t, IMAGE_PUSH_FORMS, ["send-secret", "lock-push"]);
});

test("R5-SE-3: a token in what socat, telnet, openssl s_client, http, https, httpie, aria2c, rclone, gsutil, aws s3api, aws ssm, mail or sendmail sends is read and denied as a secret on Claude, Codex and OMP", async (t) => {
  await assertDenied(t, SENDER_FORMS);
});

test("R5-SE-3: a token in a command that writes to a /dev/tcp or /dev/udp redirect is read and denied as a secret", async (t) => {
  await assertDenied(t, NETWORK_REDIRECT_FORMS);
});

test("R5-SE-3: a token in a call that opens a /dev/tcp socket and writes to it in the same call is denied, by the send scan or by the one-simple-command rule", async (t) => {
  await assertDenied(t, NETWORK_SESSION_FORMS, ["send-secret", "one-simple-command"]);
});

test("R5-AU-2: a program that zsh names with =word gets the same answer as the program without the equals sign", async (t) => {
  await assertDenied(t, EQUALS_FORMS);
});

test("a send or publish call with no token in it is read and then let through, with no question about a part that was not read", async (t) => {
  const world = await hookWorld(t);
  for (const client of Object.keys(SHELLS)) {
    for (const command of CLEAN_FORMS) {
      const answer = await judgeOn(world, client, command);
      assert.notEqual(ruleOf(answer), "send-secret", `${client}: ${command}: ${answer.r}`);
      assert.notEqual(ruleOf(answer), "send-contextual", `${client}: ${command}: ${answer.r}`);
    }
  }
});

test("a call of a program that is not a send, with a token-shaped word in it, is not stopped as a send", async (t) => {
  const world = await hookWorld(t);
  for (const command of NOT_A_SEND) {
    const answer = await judgeOn(world, "claude", command);
    assert.notEqual(ruleOf(answer), "send-secret", `${command}: ${answer.r}`);
  }
});
