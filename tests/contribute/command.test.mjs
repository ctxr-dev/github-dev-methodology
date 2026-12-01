import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { meta, run } from "../../plugins/calmer/skills/calmer/scripts/commands/contribute.mjs";
import { readRecord } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/record.mjs";
import { EXIT } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { SESSION_A } from "../worktrees/lib/env.mjs";
import { PULL_TEXT, sendWorld } from "./helpers/send-world.mjs";

function contextOf(world, extra = {}) {
  const { deps } = world;
  return {
    home: world.home, accountHome: deps.accountHome, atomic: world.atomic, exec: deps.exec, env: deps.env, masker: world.masker, session: SESSION_A, now: () => world.clock.now,
    cwd: world.repo, assertSendable: deps.assertSendable, who: deps.who, hide: deps.hide, upstream: world.upstream, checks: world.fake.checks, installed: deps.installed,
    isTerminal: false, client: deps.client, ...extra,
  };
}

const text = (result) => result.lines.join("\n");

test("the command names its flags and is offered to every client", () => {
  assert.deepEqual(meta.surfaces, ["claude", "omp", "codex"]);
  assert.match(meta.usage, /--from-drift <id>/);
  assert.match(meta.usage, /--distinct <n>/);
  assert.match(meta.usage, /send --apply <preview-id>/);
});

test("the entry asks the safety question before anything else and sends nothing", async (t) => {
  const world = sendWorld(t);
  const result = await run([], contextOf(world));
  assert.equal(result.exit, EXIT.ok, text(result));
  assert.match(text(result), /could this let someone get around a lock or leak a secret/);
  assert.match(text(result), /--security no/);
  assert.deepEqual(world.upstream.writes(), []);
});

test("a wrong flag, value or combination is a usage failure that touches nothing", async (t) => {
  const world = sendWorld(t);
  const ctx = contextOf(world);
  const cases = [["--bogus"], ["extra"], ["--security", "maybe"], ["--distinct", "x"], ["start", "fix-1"], ["send"], ["send", "--apply", "abc", "--text-file", "x.json"], ["send", "--apply", "abc", "--issue-only"]];
  for (const args of cases) assert.equal((await run(args, ctx)).exit, EXIT.usage, args.join(" "));
  assert.deepEqual(world.upstream.calls, []);
});

test("C177: the apply flag is read only as --apply <id> directly after send, and every other form is a usage failure that prints the usage line", async (t) => {
  const world = sendWorld(t);
  const ctx = contextOf(world);
  const forms = [
    ["send", "--apply=abc"], ["send", "--issue-only", "--apply", "abc"], ["send", "--text-file", "x.json", "--apply", "abc"],
    ["send", "--bogus", "--apply", "abc"], ["send", "--apply"], ["send", "--apply", "--issue-only"], ["send", "FIX-1", "--apply", "abc"],
    ["send", "--apply", "abc", "FIX-1"], ["--apply", "abc"], ["--apply=abc"], ["start", "--apply", "abc"],
  ];
  for (const args of forms) {
    const result = await run(args, ctx);
    assert.equal(result.exit, EXIT.usage, args.join(" "));
    assert.equal(result.lines.at(-1), `usage: ${meta.usage}`, args.join(" "));
  }
  assert.deepEqual(world.upstream.calls, []);
});

test("a drift group that does not exist is refused with its reason", async (t) => {
  const world = sendWorld(t);
  const result = await run(["--from-drift", "gh@2.110.0"], contextOf(world));
  assert.equal(result.exit, EXIT.error);
  assert.match(text(result), /no drift record yet/);
});

test("start, send and apply run through the command and write publicly only at apply", async (t) => {
  const world = sendWorld(t);
  const ctx = contextOf(world);
  const started = await run(["start"], ctx);
  assert.equal(started.exit, EXIT.ok, text(started));
  assert.equal(readRecord({ home: world.home, id: "FIX-1" }).state, "started");
  world.commitFix();
  const file = join(world.base, "text.json");
  writeFileSync(file, JSON.stringify(PULL_TEXT));
  const previewed = await run(["send", "--text-file", file], ctx);
  assert.equal(previewed.exit, EXIT.ok, text(previewed));
  assert.deepEqual(world.upstream.writes(), []);
  const applied = await run(["send", "--apply", previewed.data.previewId], ctx);
  assert.equal(applied.exit, EXIT.ok, text(applied));
  assert.deepEqual(world.upstream.writes().map((call) => call.method), ["fork", "push", "createPull"]);
  assert.equal(readRecord({ home: world.home, id: "FIX-1" }).pull, 77);
});
