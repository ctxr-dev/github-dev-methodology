import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { run } from "../../plugins/calmer/skills/calmer/scripts/commands/config.mjs";
import { EXIT } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { HOOKLESS } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/git.mjs";
import { readSwitches } from "../../plugins/calmer/skills/calmer/scripts/core/switch.mjs";
import { run as runSecrets } from "../../plugins/calmer/skills/calmer/scripts/commands/secrets.mjs";
import { moveBoth } from "./lib/move.mjs";
import { GLOBAL_STAMP, ORG_STAMP, REPO_STAMP, fakeExec, globalFile, layerDoc, orgFile, read, repoFile, world, write } from "./lib/world.mjs";

const text = (result) => result.lines.join("\n");
const FLOW = { id: "flow", flags: { "worktrees.enabled": false }, uses: ["change-host", "work-items"], inertReasons: {} };
const BRANCHES = { id: "branches-only", flags: {}, uses: [], inertReasons: { review: "this profile does not use reviews" } };
const profiles = new Map([["flow", FLOW], ["branches-only", BRANCHES]]);

test("explain names the effective value and its source", async (t) => {
  const ctx = world(t, { profiles });
  write(orgFile(ctx.home), layerDoc(ORG_STAMP, { "tracker.kind": "github" }));
  const result = await run(["explain", "tracker.kind"], ctx);
  assert.equal(result.exit, EXIT.ok);
  assert.deepEqual(result.data, { key: "tracker.kind", value: "github", source: "org" });
  assert.match(text(result), /tracker\.kind.*github.*org/);
  assert.deepEqual((await run(["explain", "profile"], ctx)).data, { key: "profile", value: "branches-only", source: "default" });
  assert.equal((await run(["explain", "no.such"], ctx)).exit, EXIT.usage);
});

test("explain shows an inert key with its reason and the ignored setting", async (t) => {
  const ctx = world(t, { profiles });
  write(globalFile(ctx.home), layerDoc(GLOBAL_STAMP, { "review.enabled": true }));
  const result = await run(["explain", "review.enabled"], ctx);
  assert.equal(result.data.inert, true);
  assert.equal(result.data.reason, "this profile does not use reviews");
  assert.match(text(result), /this profile does not use reviews/);
});

test("explain lists the profile-derived flags among the effective values and the file holds no flag", async (t) => {
  const ctx = world(t, { profiles });
  write(repoFile(ctx.home), layerDoc(REPO_STAMP, { profile: "flow" }, { active: true }));
  const before = readFileSync(repoFile(ctx.home), "utf8");
  const result = await run(["explain"], ctx);
  assert.equal(result.exit, EXIT.ok);
  const flags = result.data.values.filter((entry) => entry.profile_derived);
  assert.deepEqual(flags.map((entry) => entry.key).sort(), ["review.enabled", "worktrees.enabled"]);
  assert.deepEqual(flags.find((entry) => entry.key === "worktrees.enabled"), { key: "worktrees.enabled", value: false, source: "profile", profile_derived: true });
  assert.match(text(result), /worktrees\.enabled/);
  assert.equal(readFileSync(repoFile(ctx.home), "utf8"), before);
  assert.deepEqual(Object.keys(read(repoFile(ctx.home)).set), ["profile"]);
});

test("explain of a default-only key still shows its value", async (t) => {
  const ctx = world(t, { profiles });
  assert.deepEqual((await run(["explain", "size.limit"], ctx)).data, { key: "size.limit", value: 400, source: "default" });
});

test("config move moves the repository layer and the worktree paths to the new name", async (t) => {
  const exec = fakeExec({ outputs: {} });
  const ctx = world(t, { exec });
  const oldWorktrees = join(ctx.home, "worktrees/github.com/acme/widgets/fix/1-x");
  let listed = oldWorktrees;
  mkdirSync(oldWorktrees, { recursive: true });
  const common = join(ctx.cwd, ".git");
  const adminDir = join(common, "worktrees", "1-x");
  mkdirSync(adminDir, { recursive: true });
  writeFileSync(join(adminDir, "gitdir"), `${join(oldWorktrees, ".git")}\n`);
  const answer = (stdout) => ({ status: 0, signal: null, stdout: `${stdout}\n`, stderr: "", error: null });
  exec.run = ((original) => (tool, args = [], options = {}) => {
    const line = args.join(" ");
    if (tool === "git" && line.endsWith("worktree list --porcelain")) return { status: 0, stdout: `worktree ${ctx.cwd}\nHEAD abc\nbranch refs/heads/main\n\nworktree ${listed}\nHEAD def\nbranch refs/heads/fix/1-x\n`, stderr: "", error: null };
    if (tool === "git" && line.endsWith("rev-parse --path-format=absolute --git-common-dir")) return answer(common);
    if (tool === "git" && line.endsWith("rev-parse --path-format=absolute --git-dir")) return answer(adminDir);
    if (tool === "git" && line.includes("worktree move")) listed = args.at(-1);
    return original(tool, args, options);
  })(exec.run);
  write(repoFile(ctx.home), layerDoc(REPO_STAMP, { profile: "flow" }, { active: true }));
  const result = await moveBoth(ctx, "github.com/acme/widgets", "github.com/acme/calmer");
  assert.equal(result.exit, EXIT.ok, text(result));
  assert.equal(existsSync(repoFile(ctx.home)), false);
  const moved = join(ctx.home, "repos/github.com/acme/calmer/config.json");
  assert.deepEqual(read(moved), layerDoc("repo:github.com/acme/calmer", { profile: "flow" }, { active: true }));
  assert.deepEqual(exec.calls.filter((call) => call.includes("move")), [["git", ...HOOKLESS, `--git-dir=${common}`, "worktree", "move", "--", oldWorktrees, join(ctx.home, "worktrees/github.com/acme/calmer/fix/1-x")]]);
});

test("config move refuses a missing source, an existing target, a bad name and the same name", async (t) => {
  const ctx = world(t);
  assert.equal((await run(["move", "github.com/acme/widgets", "github.com/acme/calmer"], ctx)).exit, EXIT.usage);
  write(repoFile(ctx.home), layerDoc(REPO_STAMP, {}, { active: true }));
  write(join(ctx.home, "repos/github.com/acme/calmer/config.json"), layerDoc("repo:github.com/acme/calmer", {}, { active: true }));
  assert.equal((await run(["move", "github.com/acme/widgets", "github.com/acme/calmer"], ctx)).exit, EXIT.conflict);
  assert.equal((await run(["move", "github.com/acme/widgets", "github.com/acme/widgets"], ctx)).exit, EXIT.usage);
  assert.equal((await run(["move", "github.com/acme/widgets", "../escape"], ctx)).exit, EXIT.usage);
  assert.equal((await run(["move", "github.com/acme/widgets"], ctx)).exit, EXIT.usage);
  assert.equal(existsSync(repoFile(ctx.home)), true);
});

const ITEM_75 = (until) => `Calmer's locks are switched off until ${until}. Type calmer config guard on in your terminal to switch them on again.`;
const ITEM_960 = "Calmer's locks and secret checks are on.";
const ITEM_36 = "This command needs you. Run it in your own terminal, outside Claude, Codex and OMP. Nothing was changed.";
const ITEM_76 = "Calmer switches checks off for 24 hours at most. Give a length from 1m to 24h, for example --for 2h. Nothing was changed.";
const switchPath = (home) => join(home, "state/switch.json");

test("guard off switches the locks off for one hour by default and guard on switches them back", async (t) => {
  const ctx = world(t);
  const off = await run(["guard", "off"], ctx);
  assert.equal(off.exit, EXIT.ok);
  assert.equal(read(switchPath(ctx.home)).guard.until, "2026-12-01T11:00:00.000Z");
  assert.ok(text(off).includes("Calmer's locks are switched off until"));
  assert.ok(text(off).includes("Type calmer config guard on in your terminal to switch them on again."));
  assert.equal(readSwitches({ home: ctx.home, now: ctx.now }).guard.active, true);
  const on = await run(["guard", "on"], ctx);
  assert.equal(on.exit, EXIT.ok);
  assert.equal(readSwitches({ home: ctx.home, now: ctx.now }).guard.active, false);
  assert.ok(ITEM_75("x").startsWith("Calmer's locks are switched off until"));
});

test("guard off takes a length from one minute to 24 hours and refuses the rest with the approved sentence", async (t) => {
  const ctx = world(t);
  assert.equal((await run(["guard", "off", "--for", "30m"], ctx)).exit, EXIT.ok);
  assert.equal(read(switchPath(ctx.home)).guard.until, "2026-12-01T10:30:00.000Z");
  assert.equal((await run(["guard", "off", "--for", "24h"], ctx)).exit, EXIT.ok);
  assert.equal(read(switchPath(ctx.home)).guard.until, "2026-12-02T10:00:00.000Z");
  await run(["guard", "on"], ctx);
  for (const length of ["25h", "0m", "soon", "-1h", "1d", "1441m", ""]) {
    const result = await run(["guard", "off", "--for", length], ctx);
    assert.equal(result.exit, EXIT.usage, length);
    assert.equal(text(result), ITEM_76, length);
    assert.equal(readSwitches({ home: ctx.home, now: ctx.now }).guard.active, false);
  }
  assert.equal(text(await run(["guard", "off", "--for"], ctx)), ITEM_76);
});

test("guard off under a client, with no terminal or with an unreadable process table writes nothing", async (t) => {
  for (const extra of [{ exec: fakeExec({ ancestor: "claude" }) }, { exec: fakeExec({ ancestor: "codex" }) }, { exec: fakeExec({ ancestor: "omp" }) }, { exec: fakeExec({ ancestor: "unknown" }) }, { isTerminal: false }]) {
    const ctx = world(t, extra);
    const result = await run(["guard", "off"], ctx);
    assert.equal(result.exit, EXIT.error);
    assert.equal(text(result), ITEM_36);
    assert.equal(existsSync(switchPath(ctx.home)), false);
  }
});

test("guard on still works under a client and switching on never needs a terminal", async (t) => {
  const terminal = world(t);
  await run(["guard", "off"], terminal);
  const underClient = { ...terminal, exec: fakeExec({ ancestor: "claude" }), isTerminal: false };
  assert.equal((await run(["guard", "on"], underClient)).exit, EXIT.ok);
  assert.equal(readSwitches({ home: terminal.home, now: terminal.now }).guard.active, false);
  assert.equal((await run(["guard", "off"], underClient)).exit, EXIT.error);
  assert.equal((await run(["guard", "sideways"], terminal)).exit, EXIT.usage);
  assert.equal((await run(["guard"], terminal)).exit, EXIT.usage);
});

test("guard off keeps the secrets switch that secrets off wrote", async (t) => {
  const ctx = world(t);
  assert.equal((await runSecrets(["off", "--for", "20m"], { ...ctx, ancestor: null })).exit, EXIT.ok);
  await run(["guard", "off"], ctx);
  const file = read(switchPath(ctx.home));
  assert.equal(file.secrets.until, "2026-12-01T10:20:00.000Z");
  assert.ok(file.guard.until);
});

test("guard on ends both switches, so the secret checks are back at once as the banner and doctor say", async (t) => {
  const ctx = world(t);
  await runSecrets(["off"], { ...ctx, ancestor: null });
  await run(["guard", "off"], ctx);
  const before = readSwitches({ home: ctx.home, now: ctx.now });
  assert.deepEqual([before.guard.active, before.secrets.active], [true, true]);
  const on = await run(["guard", "on"], ctx);
  assert.equal(on.exit, EXIT.ok);
  assert.deepEqual(readSwitches({ home: ctx.home, now: ctx.now }), { guard: { active: false, until: null }, secrets: { active: false, until: null } });
  assert.equal(text(on), ITEM_960);
  assert.deepEqual(on.data, { guard: { active: true }, secrets: { active: true } });
});

test("guard on ends a secrets switch that stands alone, under a client and with no terminal too", async (t) => {
  const terminal = world(t);
  await runSecrets(["off", "--for", "2h"], { ...terminal, ancestor: null });
  const underClient = { ...terminal, exec: fakeExec({ ancestor: "claude" }), isTerminal: false };
  assert.equal((await run(["guard", "on"], underClient)).exit, EXIT.ok);
  assert.equal(readSwitches({ home: terminal.home, now: terminal.now }).secrets.active, false);
});

test("guard on with no switch file changes nothing and prints the same sentence", async (t) => {
  const ctx = world(t);
  assert.equal(text(await run(["guard", "on"], ctx)), ITEM_960);
  assert.deepEqual(readSwitches({ home: ctx.home, now: ctx.now }), { guard: { active: false, until: null }, secrets: { active: false, until: null } });
});

test("explain names an unknown key that a layer file holds and ignores it", async (t) => {
  const ctx = world(t, { profiles });
  write(globalFile(ctx.home), layerDoc(GLOBAL_STAMP, { "nope.key": 1, "size.limit": 300 }));
  const result = await run(["explain", "size.limit"], ctx);
  assert.equal(result.exit, EXIT.ok);
  assert.equal(result.data.value, 300);
  assert.match(text(result), /global layer holds the unknown key nope\.key, which is ignored/);
  assert.deepEqual(result.data.ignored, [{ scope: "global", keys: ["nope.key"] }]);
});
