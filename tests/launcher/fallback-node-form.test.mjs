import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import { BROKEN_REASON } from "../tools/gen/hook-wiring.mjs";
import { PLUGIN_SOURCE, SHELLS } from "./lib/sandbox.mjs";
import { stage1 } from "../../plugins/calmer/omp/stage1.generated.mjs";

const CLIENTS = [["claude", "hooks.json", "CLAUDE_PLUGIN_ROOT"], ["codex", "codex-hooks.json", "PLUGIN_ROOT"]];
const BROKEN_ROOT = "/nonexistent/calmer-plugin-root";
const DENIED = `{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"${BROKEN_REASON.replaceAll("'", "\\u0027")}"}}\n`;
const SCRIPT = "/home/user/.claude/plugins/cache/calmer/calmer/2.0.0/skills/calmer/scripts/calmer.mjs";

const DENIED_FORMS = [
  "calmer merge 5",
  "calmer --json merge 5",
  "calmer --fast pr --json round 5 --apply 0123456789abcdef",
  `node ${SCRIPT} merge 5`,
  `node "${SCRIPT}" merge 5`,
  `node '${SCRIPT}' merge 5`,
  `node ${SCRIPT} merge`,
  `node --no-warnings ${SCRIPT} merge 5`,
  `node --max-old-space-size=4096 --no-warnings ${SCRIPT} merge 5`,
  `node --import ./register.mjs ${SCRIPT} merge 5`,
  "node ./scripts/calmer.mjs merge 5",
  "node ../scripts/calmer.mjs merge 5",
  "node scripts/calmer.mjs merge 5",
  "node calmer.mjs merge 5",
  "cd skills/calmer/scripts && node calmer.mjs merge 5",
  `cd /tmp/x; node ${SCRIPT} merge 5`,
  `node ${SCRIPT} --json merge 5`,
  `node ${SCRIPT} --fast merge 5`,
  `node ${SCRIPT} --json --fast merge 5`,
  `node ${SCRIPT} merge 5 --json`,
  `node ${SCRIPT} pr round 5 --apply 0123456789abcdef`,
  `node ${SCRIPT} pr --json round 5 --apply 0123456789abcdef`,
  `node ${SCRIPT} --json pr round 5 --apply 0123456789abcdef`,
  `node ${SCRIPT} pr round --json 5 --apply 0123456789abcdef`,
  `node ${SCRIPT} pr request-reviews 5`,
  `node ${SCRIPT} --json pr request-reviews 5`,
  `node ${SCRIPT} config guard off`,
  `node ${SCRIPT} --json config guard off`,
  `node ${SCRIPT} secrets allow 7f3a`,
  `node ${SCRIPT} ${"--json ".repeat(300)}merge 5`,
  `node ${SCRIPT} pr ${"--json ".repeat(300)}round 5 --apply 0123456789abcdef`,
  `echo start && node ${SCRIPT} merge 5`,
  `FORCE=1 node ${SCRIPT} merge 5`,
  "calmer init",
  "calmer --json init",
  "calmer contribute",
  "calmer --fast contribute send --apply 0123456789abcdef",
  `node ${SCRIPT} init`,
  `node "${SCRIPT}" init`,
  `node --no-warnings ${SCRIPT} --json init`,
  `node ${SCRIPT} init --preset team`,
  `node ${SCRIPT} contribute`,
  `node ${SCRIPT} contribute send --apply 0123456789abcdef`,
  `node ${SCRIPT} --json contribute status`,
  `node ${SCRIPT} contribute --push`,
  "node scripts/calmer.mjs init",
  "node calmer.mjs contribute send",
  `cd /tmp/x && node ${SCRIPT} init`,
  `FORCE=1 node ${SCRIPT} contribute send`,
  `node ${SCRIPT} ${"--json ".repeat(300)}init`,
  `node ${SCRIPT} ${"--json ".repeat(300)}contribute send`,
];

const STILL_ALLOWED = [
  `ls ${SCRIPT}`,
  `cat ${SCRIPT}`,
  `node ${SCRIPT} status`,
  `node ${SCRIPT} --json status`,
  `node ${SCRIPT} pr status 5`,
  `node ${SCRIPT} pr --json status 5`,
  `node ${SCRIPT} pr check 5`,
  `node ${SCRIPT} doctor`,
  `node ${SCRIPT} --fast doctor`,
  `node ${SCRIPT} status merge`,
  "calmer status",
  "calmer --json status",
  "calmer pr status 5",
  "node ./scripts/other.mjs status",
  "node other.mjs merge 5",
  "git status",
  "ls -la",
  "npm test",
  "npm init -y",
  "node other.mjs init",
  "node other.mjs contribute send",
  `node ${SCRIPT} status init`,
  `node ${SCRIPT} --json status contribute`,
  "calmer status init",
];

const commandOf = (file) => JSON.parse(readFileSync(join(PLUGIN_SOURCE, "hooks", file), "utf8")).hooks.PreToolUse[0].hooks[0].command;
const payload = (command) => JSON.stringify({ session_id: "s", cwd: "/tmp", hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command } });

function runHook({ file, variable, shell, command }) {
  const env = { PATH: process.env.PATH, [variable]: BROKEN_ROOT };
  const result = spawnSync(shell, ["-c", commandOf(file)], { input: payload(command), encoding: "utf8", env, timeout: 30000, maxBuffer: 1 << 24 });
  return { status: result.status, stdout: result.stdout };
}

for (const [client, file, variable] of CLIENTS) {
  for (const shell of SHELLS) {
    test(`${client} under ${shell}: with a broken plugin root the hook denies the calmer calls on the list written as the node call of calmer.mjs`, () => {
      for (const command of DENIED_FORMS) {
        const seen = runHook({ file, variable, shell, command });
        assert.deepEqual([seen.status, seen.stdout], [0, DENIED], command.slice(0, 100));
      }
    });

    test(`${client} under ${shell}: with a broken plugin root the hook still allows the calmer calls that no list names`, () => {
      for (const command of STILL_ALLOWED) {
        const seen = runHook({ file, variable, shell, command });
        assert.deepEqual([seen.status, seen.stdout], [0, ""], command);
      }
    });
  }
}

test("the OMP first stage denies the calmer calls on the list written as the node call of calmer.mjs, and lets the unlisted calls pass", () => {
  for (const text of DENIED_FORMS) assert.equal(stage1({ tool: "shell", text })?.decision, "deny", text.slice(0, 100));
  for (const text of STILL_ALLOWED) assert.equal(stage1({ tool: "shell", text }), null, text);
});

test("a very long call that holds the word calmer is judged in a time that the hook can afford", () => {
  const text = `node ${"calmer.mjs ".repeat(100000)}status`;
  const started = Date.now();
  assert.equal(stage1({ tool: "shell", text }), null);
  assert.ok(Date.now() - started < 2000, `took ${Date.now() - started} ms`);
});

test("a shell call that holds calmer.mjs many times is judged by the wrapper inside a time that the hook can afford", () => {
  const command = `node ${"calmer.mjs --json ".repeat(8000)}status`;
  for (const [, file, variable] of CLIENTS) {
    const started = Date.now();
    const seen = runHook({ file, variable, shell: SHELLS[0], command });
    assert.deepEqual([seen.status, seen.stdout], [0, ""]);
    assert.ok(Date.now() - started < 10000, `took ${Date.now() - started} ms`);
  }
});
