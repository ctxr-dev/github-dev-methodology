import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import { meta, run } from "../../plugins/calmer/skills/calmer/scripts/commands/naming.mjs";
import { gitRefCheck } from "../../plugins/calmer/skills/calmer/scripts/core/naming/check.mjs";
import { KINDS } from "../../plugins/calmer/skills/calmer/scripts/core/naming/tokens.mjs";
import { EXIT } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { SCRIPTS_DIR } from "../seams/lib/tmp.mjs";
import { realGit } from "./lib/names.mjs";

const ctx = { refCheck: gitRefCheck(realGit) };
const VALUES = ["--key", "ABC-123", "--type", "feat", "--scope", "auth", "--title", "Handle empty password at login"];

test("the command is hidden, has no surface, and has a description and a usage", () => {
  assert.equal(meta.hidden, true);
  assert.equal(meta.surfaces, "none");
  assert.deepEqual(meta.needs, []);
  assert.equal(typeof meta.description, "string");
  assert.match(meta.usage, /naming/);
});

test("render prints the text of each card", async () => {
  const branch = await run(["render", "branch", ...VALUES], ctx);
  assert.deepEqual([branch.exit, branch.lines], [EXIT.ok, ["feat/ABC-123-handle-empty-password-at-login"]]);
  const prefixed = await run(["render", "branch", "--option", "calmer-prefixed", ...VALUES], ctx);
  assert.deepEqual(prefixed.lines, ["calmer/feat/ABC-123-handle-empty-password-at-login"]);
  const title = await run(["render", "title", "--template", "\\[<key>\\] <title>", ...VALUES], ctx);
  assert.deepEqual(title.lines, ["[ABC-123] Handle empty password at login"]);
  const own = await run(["render", "body", "--option", "own", ...VALUES], ctx);
  assert.deepEqual([own.exit, own.lines, own.data.mode], [EXIT.ok, [], "own"]);
});

test("a missing value, an unknown name and a bad usage are errors with a reason", async () => {
  const missing = await run(["render", "title", "--title", "x"], ctx);
  assert.deepEqual([missing.exit, missing.errors[0].message], [EXIT.error, "needs a value for: type"]);
  const unknown = await run(["render", "branch", "--template", "<ticket>", ...VALUES], ctx);
  assert.equal(unknown.exit, EXIT.error);
  assert.match(unknown.errors[0].message, /unknown name: ticket/);
  for (const args of [[], ["bogus"], ["render"], ["render", "tag"], ["render", "branch", "--nope", "1"], ["render", "branch", "--key"]]) assert.equal((await run(args, ctx)).exit, EXIT.usage, args.join(" "));
});

test("find-key asks the user when two keys are in one name", async () => {
  assert.deepEqual((await run(["find-key", "ABC-1-fix"], ctx)).data.key, "ABC-1");
  assert.deepEqual((await run(["find-key", "cleanup"], ctx)).lines, ["no key"]);
  const two = await run(["find-key", "ABC-1-and-ABC-2-fix"], ctx);
  assert.deepEqual([two.exit, two.data.state], [EXIT.needsUser, "ambiguous"]);
});

test("check prints the four previews and exits 1 for a pattern git refuses", async () => {
  const good = await run(["check", "branch"], ctx);
  assert.equal(good.exit, EXIT.ok);
  assert.equal(good.lines.length, 4);
  const bad = await run(["check", "branch", "--template", "<type>/<title>~x"], ctx);
  assert.equal(bad.exit, EXIT.error);
  assert.ok(bad.lines.some((line) => line.startsWith("problem: all values:")));
  const warned = await run(["check", "title", "--template", "<title>", "--merge", "squash"], ctx);
  assert.equal(warned.exit, EXIT.ok);
  assert.ok(warned.lines.some((line) => /^warning: .*no type: part/.test(line)));
});

test("own prints the context line and the git command and refuses a bad base", async () => {
  const plan = await run(["own", "--key", "ABC-123", "--root", "/tmp/wt", "--base", "origin/main"], ctx);
  assert.equal(plan.exit, EXIT.ok);
  assert.match(plan.lines[0], /^Work key: ABC-123\. /);
  assert.equal(plan.lines[1], "git worktree add --detach --lock --reason calmer key=ABC-123 /tmp/wt/ABC-123 origin/main");
  const bare = await run(["own", "--no-key", "--root", "/tmp/wt", "--base", "main"], ctx);
  assert.match(bare.data.folder, /^work-[a-z0-9]{4}$/);
  assert.equal((await run(["own", "--key", "A-1", "--root", "/tmp/wt", "--base", "--force"], ctx)).exit, EXIT.error);
});

test("the dispatcher finds and runs the command", () => {
  const result = spawnSync(process.execPath, [join(SCRIPTS_DIR, "calmer.mjs"), "naming", "render", "branch", ...VALUES], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /feat\/ABC-123-handle-empty-password-at-login/);
});

test("a refusal prints its reason as a line, through the dispatcher and in the result", async () => {
  const refused = await run(["check", "branch", "--option", "custom", "--template", "<ticket>-<title>"], ctx);
  assert.deepEqual(refused.lines, [refused.errors[0].message]);
  assert.deepEqual((await run(["check", "foo"], ctx)).lines, [`name one of: ${KINDS.join(", ")}`]);
  const result = spawnSync(process.execPath, [join(SCRIPTS_DIR, "calmer.mjs"), "naming", "check", "branch", "--option", "custom", "--template", "<ticket>-<title>"], { encoding: "utf8" });
  assert.equal(result.status, EXIT.error);
  assert.match(`${result.stdout}${result.stderr}`, /unknown name: ticket/);
});

test("a hash transform in a branch pattern is refused with its reason by render, check and the dispatcher, and no name is changed silently", async () => {
  const template = "<type>/<key:hash>-<title>";
  const rendered = await run(["render", "branch", "--template", template, "--key", "42", "--type", "fix", "--title", "null check"], ctx);
  assert.equal(rendered.exit, EXIT.error);
  assert.deepEqual(rendered.lines, [rendered.errors[0].message]);
  assert.match(rendered.errors[0].message, /the hash transform cannot be used in a branch pattern, because a branch name cannot hold #; use <key> for the digits/);
  const checked = await run(["check", "branch", "--template", template], ctx);
  assert.equal(checked.exit, EXIT.error);
  assert.ok(checked.lines.some((line) => /cannot be used in a branch pattern/.test(line)), checked.lines.join("\n"));
  const result = spawnSync(process.execPath, [join(SCRIPTS_DIR, "calmer.mjs"), "naming", "render", "branch", "--template", template, "--key", "42", "--type", "fix", "--title", "null check"], { encoding: "utf8" });
  assert.equal(result.status, EXIT.error);
  assert.match(`${result.stdout}${result.stderr}`, /cannot be used in a branch pattern/);
  assert.equal((await run(["render", "title", "--template", "<key:hash> <title>", "--key", "42", "--title", "null check"], ctx)).lines[0], "#42 null check");
});
