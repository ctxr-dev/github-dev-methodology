import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { answerLine } from "../../plugins/calmer/skills/calmer/scripts/clients/drift-session.mjs";
import { runHook } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { PROBE_LINE } from "../../plugins/calmer/skills/calmer/scripts/clients/session.mjs";
import { hookSwitches } from "../../plugins/calmer/skills/calmer/scripts/clients/switches.mjs";
import { ASSETS_DIR } from "../../plugins/calmer/skills/calmer/scripts/core/config/context.mjs";
import { CUT_NOTE, HEADER, SESSION_MAX } from "../../plugins/calmer/skills/calmer/scripts/core/context/session.mjs";
import { loadRows } from "../../plugins/calmer/skills/calmer/scripts/core/drift/contracts.mjs";
import { driftStatePath } from "../../plugins/calmer/skills/calmer/scripts/core/drift/store.mjs";
import { tmpDir } from "../seams/lib/tmp.mjs";
import { IDENTITY, homeWithMerge } from "./lib/scoped-home.mjs";

const NOW = Date.UTC(2026, 11, 1, 12);
const ROWS = loadRows(join(ASSETS_DIR, "contracts")).filter((row) => ["claude.version", "git.version"].includes(row.id));
const answer = (stdout, status = 0) => ({ status, stdout, stderr: "", error: null, signal: null });
const BROKEN_CLAUDE = { claude: answer("unexpected text", 1), git: answer("git version 2.50.0\n") };
const GOOD_TOOLS = { claude: answer("2.1.200 (Claude Code)\n"), git: answer("git version 2.50.0\n") };
const NOTICE_START = "A tool that Calmer relies on has changed: claude unknown";
const LOCK_START = "What agents may do on their own";
const LAUNCH_VARIABLES = 36;

const launchVariables = (count) => Object.fromEntries(Array.from({ length: count }, (_, index) => [`GIT_CONFIG_KEY_${index}`, "k"]));
const execOf = (outputs) => ({ run: (tool, args) => (tool === "git" && ["var", "config"].includes(args[0]) ? answer("", 1) : outputs[tool]) });

async function sessionLines(t, { outputs, count }) {
  const home = await homeWithMerge(tmpDir(t, "session-cap-"), "ask");
  rmSync(driftStatePath(home));
  const ports = { account: home, home, identity: IDENTITY, now: () => NOW, switches: hookSwitches({ home }), script: "/p/scripts/calmer.mjs", exec: execOf(outputs), driftRows: ROWS, providers: [] };
  const out = await runHook({ client: "claude", event: "SessionStart", payload: { session_id: "s1", cwd: home }, env: launchVariables(count), ports });
  const text = out.out.hookSpecificOutput.additionalContext;
  return { text, lines: text.split("\n") };
}

test("I5: a context that nearly fills the cap still holds the probe request and the drift notice whole, inside 8,000 characters", async (t) => {
  const { text, lines } = await sessionLines(t, { outputs: BROKEN_CLAUDE, count: LAUNCH_VARIABLES });
  assert.ok(text.length <= SESSION_MAX, `${text.length} characters`);
  assert.equal(lines[0], HEADER);
  assert.ok(lines.includes(CUT_NOTE.trim()));
  assert.ok(lines.some((line) => line.startsWith(LOCK_START)));
  assert.ok(lines.includes(PROBE_LINE));
  assert.ok(lines.some((line) => line.startsWith(NOTICE_START)));
  assert.equal(lines.at(-1), answerLine("claude@unknown"));
});

test("I5: the probe request alone stays inside the cap at every number of launch lines from 30 to 48", async (t) => {
  for (let count = 30; count <= 48; count += 1) {
    const { text, lines } = await sessionLines(t, { outputs: GOOD_TOOLS, count });
    assert.ok(text.length <= SESSION_MAX, `${count} launch lines gave ${text.length} characters`);
    assert.equal(lines.at(-1), PROBE_LINE, `${count} launch lines`);
    assert.ok(lines.some((line) => line.startsWith(LOCK_START)), `${count} launch lines`);
  }
});

test("I5: a short context keeps the order of the lines: the lock sentence, the probe request, then the notice", async (t) => {
  const { lines } = await sessionLines(t, { outputs: BROKEN_CLAUDE, count: 0 });
  const at = (match) => lines.findIndex(match);
  const lock = at((line) => line.startsWith(LOCK_START));
  const probe = at((line) => line === PROBE_LINE);
  const notice = at((line) => line.startsWith(NOTICE_START));
  assert.ok(lock > 0 && probe === lock + 1 && notice === probe + 1, `${lock} ${probe} ${notice}`);
  assert.ok(!lines.includes(CUT_NOTE.trim()));
});
