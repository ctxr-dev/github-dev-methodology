import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { run } from "../../plugins/calmer/skills/calmer/scripts/commands/contribute.mjs";
import { FAILING_INPUT_LIMIT, failingInputProblem } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/failing-input.mjs";
import { EXIT } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { ROOT } from "../canary/harness.mjs";
import { SESSION_A } from "../worktrees/lib/env.mjs";
import { sendWorld } from "./helpers/send-world.mjs";

const HUGE = 131072;
const approved = () => /^## RV-1150 .*\n\n```\n(.*)\n```/m.exec(readFileSync(join(ROOT, "tests/fixtures/copy/approved.md"), "utf8"))[1];

function contextOf(world) {
  const { deps } = world;
  return {
    home: world.home, accountHome: deps.accountHome, atomic: world.atomic, exec: deps.exec, env: deps.env, masker: world.masker, session: SESSION_A, now: () => world.clock.now,
    cwd: world.repo, assertSendable: deps.assertSendable, who: deps.who, hide: deps.hide, upstream: world.upstream, checks: world.fake.checks, installed: deps.installed,
    isTerminal: false, client: deps.client,
  };
}

const text = (result) => result.lines.join("\n");

test("the limit is 4,096 characters and the refusal line is the approved one", () => {
  assert.equal(FAILING_INPUT_LIMIT, 4096);
  assert.equal(failingInputProblem({ command: "x".repeat(FAILING_INPUT_LIMIT + 1) }), approved());
});

test("a command or an error at the limit is read, and one character more is refused", () => {
  const edge = "x".repeat(FAILING_INPUT_LIMIT);
  assert.equal(failingInputProblem({ command: edge, error: edge }), null);
  assert.notEqual(failingInputProblem({ command: `${edge}x` }), null);
  assert.notEqual(failingInputProblem({ error: `${edge}x` }), null);
});

test("no value and a value that is no text are not refused", () => {
  assert.equal(failingInputProblem({}), null);
  assert.equal(failingInputProblem({ command: undefined, error: undefined }), null);
});

for (const flag of ["--command", "--error"]) {
  test(`a ${HUGE}-character ${flag} is refused as a usage failure at once, with nothing sent and nothing cut`, async (t) => {
    const world = sendWorld(t);
    const secret = `ghp_${"a1B2".repeat(8)}`;
    const value = `${"y".repeat(FAILING_INPUT_LIMIT - 8)}${secret}${"z".repeat(HUGE)}`;
    const result = await run(["--security", "no", flag, value], contextOf(world));
    assert.equal(result.exit, EXIT.usage, text(result));
    assert.match(text(result), /longer than 4,096 characters/);
    assert.ok(!text(result).includes("a1B2"), "the refusal does not repeat the text");
    assert.deepEqual(world.upstream.calls, []);
    assert.deepEqual(world.upstream.writes(), []);
  });
}

test("a command and an error that fit are used for the search as before", async (t) => {
  const world = sendWorld(t);
  const result = await run(["--security", "no", "--command", "npm test", "--error", "boom"], contextOf(world));
  assert.notEqual(result.exit, EXIT.usage, text(result));
});
