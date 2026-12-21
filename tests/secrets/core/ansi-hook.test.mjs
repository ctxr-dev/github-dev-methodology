import assert from "node:assert/strict";
import { test } from "node:test";
import { runHook } from "../../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { hookSwitches } from "../../../plugins/calmer/skills/calmer/scripts/clients/switches.mjs";
import { hookEnv } from "../../launcher/lib/secret-env.mjs";
import { SEED } from "../../seams/lib/masker.mjs";

const ESC = "\u001b";
const MASKED = "ghp_****...(41)";
const CODES = ["7", "8", "M", "c", "=", ">"].map((final) => `${ESC}${final}`);
const CUT = 10;

const split = (code) => `${SEED.slice(0, CUT)}${code}${SEED.slice(CUT)}`;
const without = (text, code) => text.replaceAll(code, "");

const claudeText = (post) => post.out.hookSpecificOutput?.updatedToolOutput?.stdout ?? "(not replaced)";
const ompText = (answer) => answer.out.content?.[0]?.text ?? "(not replaced)";

function portsOf() {
  const { home, ports } = hookEnv();
  return { account: home, home, now: Date.now, masker: ports.masker, switches: hookSwitches({ home }) };
}

test("R6-SU L62: a token that a cursor, reset or keypad code splits is masked in a Claude result", async () => {
  const ports = portsOf();
  for (const code of CODES) {
    const response = { stdout: `token ${split(code)} done`, stderr: "", interrupted: false, isImage: false };
    const post = await runHook({ client: "claude", event: "PostToolUse", payload: { tool_name: "Bash", tool_response: response, tool_use_id: "u" }, env: {}, ports });
    assert.equal(without(claudeText(post), code), `token ${MASKED} done`, JSON.stringify(code));
  }
});

test("R6-SU L62: a token that a cursor, reset or keypad code splits is masked in an OMP result", async () => {
  const ports = portsOf();
  for (const code of CODES) {
    const response = { content: [{ type: "text", text: `error: ${split(code)}` }], details: { stderr: split(code) }, isError: true };
    const answer = await runHook({ client: "omp", event: "PostToolUse", payload: { tool_name: "bash", tool_response: response, tool_use_id: "u" }, env: {}, ports });
    assert.equal(without(ompText(answer), code), `error: ${MASKED}`, JSON.stringify(code));
    assert.equal(without(JSON.stringify(answer.out), code).includes(SEED.slice(CUT, CUT + 8)), false, JSON.stringify(code));
  }
});

test("R6-SU L62: a Codex result is not rewritten, with or without a splitting code", async () => {
  const ports = portsOf();
  for (const code of CODES) {
    const response = { stdout: `token ${split(code)} done`, stderr: "", interrupted: false, isImage: false };
    const answer = await runHook({ client: "codex", event: "PostToolUse", payload: { tool_name: "Bash", tool_response: response, tool_use_id: "u" }, env: {}, ports });
    assert.deepEqual(answer.out, {});
  }
});

test("R6-SU L62: an escape that is no code of that list does not hide the first letter of a token", async () => {
  const ports = portsOf();
  const response = { stdout: `token ${ESC}${SEED} done`, stderr: "", interrupted: false, isImage: false };
  const post = await runHook({ client: "claude", event: "PostToolUse", payload: { tool_name: "Bash", tool_response: response, tool_use_id: "u" }, env: {}, ports });
  assert.equal(claudeText(post), `token ${ESC}${MASKED} done`);
});
