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

const GLOBAL_OPTION_FORMS = [
  "git -C . push origin feature",
  "git -c k=v push origin feature",
  'git -c "core.sshCommand=ssh -i key" push origin feature',
  "git --git-dir=.git push origin feature",
  "git --git-dir .git --work-tree . push origin feature",
  "git -p --no-pager push origin feature",
  "git -C . commit -m x",
  "gh -R o/r pr merge 5",
  "gh --repo o/r pr merge 5",
  "gh pr -R o/r merge 5",
  "gh -R o/r workflow run ci.yml",
  "gh -R o/r release create v1",
  `git ${"-c a=b ".repeat(30)}push origin feature`,
  `git ${"x ".repeat(300)}status`,
  `gh ${"-R o/r ".repeat(120)}pr view 5`,
];

const STILL_ALLOWED = [
  "ls -la",
  "git status",
  "git -C . status",
  "git -c k=v log --oneline",
  "gh -R o/r pr view 5",
  "gh pr -R o/r view 5",
  "git log --oneline | grep foo",
  "git status; ls push",
  "npm test",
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
    test(`${client} under ${shell}: with a broken plugin root the hook denies git and gh written with global options`, () => {
      for (const command of GLOBAL_OPTION_FORMS) {
        const seen = runHook({ file, variable, shell, command });
        assert.deepEqual([seen.status, seen.stdout], [0, DENIED], command.slice(0, 80));
      }
    });

    test(`${client} under ${shell}: with a broken plugin root the hook still allows the commands that no list names`, () => {
      for (const command of STILL_ALLOWED) {
        const seen = runHook({ file, variable, shell, command });
        assert.deepEqual([seen.status, seen.stdout], [0, ""], command);
      }
    });
  }
}

test("the OMP first stage denies git and gh written with global options, and lets the unlisted commands pass", () => {
  for (const text of GLOBAL_OPTION_FORMS) assert.equal(stage1({ tool: "shell", text })?.decision, "deny", text.slice(0, 80));
  for (const text of STILL_ALLOWED) assert.equal(stage1({ tool: "shell", text }), null, text);
});

test("a very long call that holds the word git is judged in a time that the hook can afford", () => {
  const text = `${"git ".repeat(200000)}status`;
  const started = Date.now();
  assert.equal(stage1({ tool: "shell", text })?.decision, "deny");
  assert.ok(Date.now() - started < 2000, `took ${Date.now() - started} ms`);
});
