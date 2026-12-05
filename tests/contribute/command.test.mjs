import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { meta, run } from "../../plugins/calmer/skills/calmer/scripts/commands/contribute.mjs";
import { readRecord } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/record.mjs";
import { EXIT } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { ROOT } from "../canary/harness.mjs";
import { SESSION_A } from "../worktrees/lib/env.mjs";
import { PULL_TEXT, sendWorld } from "./helpers/send-world.mjs";

const APPROVED = readFileSync(join(ROOT, "tests/fixtures/copy/approved.md"), "utf8");

function approvedWording(number) {
  const block = APPROVED.slice(APPROVED.indexOf(`\n## ${number} - `)).split("\n```")[1];
  return /: "(.*)"$/m.exec(block)[1];
}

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
    assert.ok(result.lines.includes(`calmer: ${approvedWording(54)}`), args.join(" "));
  }
  assert.deepEqual(world.upstream.calls, []);
});

test("a drift group that does not exist is refused with its reason", async (t) => {
  const world = sendWorld(t);
  const result = await run(["--from-drift", "gh@2.110.0"], contextOf(world));
  assert.equal(result.exit, EXIT.error);
  assert.match(text(result), /no drift record yet/);
});

test("the usage line names the flags that describe a fix with no drift group", () => {
  assert.match(meta.usage, /--command <command>/);
  assert.match(meta.usage, /--error <first error line>/);
});

test("a fix with no drift group is searched by the command and error given as flags and never stops on missing words", async (t) => {
  const world = sendWorld(t);
  const ctx = contextOf(world);
  const asked = await run(["--security", "no"], ctx);
  assert.equal(asked.exit, EXIT.ok, text(asked));
  assert.equal(asked.data.stage, "failing");
  assert.match(text(asked), /--command <command> --error <first error line>/);
  assert.deepEqual(world.upstream.calls.filter((call) => call.method === "search"), []);
  const searched = await run(["--security", "no", "--command", "calmer status", "--error", "calmer: no repository here"], ctx);
  assert.equal(searched.exit, EXIT.ok, text(searched));
  assert.equal(searched.data.stage, "choose");
  assert.deepEqual(world.upstream.calls.find((call) => call.method === "search").args.terms, ["calmer status", "calmer: no repository here"]);
});

test("the command and error flags are scrubbed like every part of the bundle", async (t) => {
  const world = sendWorld(t);
  const secret = `${world.deps.who.home}/work/private-app`;
  const result = await run(["--security", "no", "--command", "calmer status", "--error", `cannot read ${secret}`], contextOf(world));
  assert.equal(result.exit, EXIT.ok, text(result));
  const terms = world.upstream.calls.find((call) => call.method === "search").args.terms;
  assert.equal(terms.join("\n").includes(world.deps.who.home), false);
});

test("the command and error flags belong to a fix with no drift group, so a drift id refuses them", async (t) => {
  const world = sendWorld(t);
  const ctx = contextOf(world);
  for (const args of [["--from-drift", "gh@2.110.0", "--command", "x"], ["--from-drift", "gh@2.110.0", "--error", "x"], ["start", "--command", "x"], ["send", "--error", "x"]]) {
    assert.equal((await run(args, ctx)).exit, EXIT.usage, args.join(" "));
  }
  assert.deepEqual(world.upstream.calls, []);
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
