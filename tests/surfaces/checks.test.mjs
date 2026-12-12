import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { NO_SURFACE_COMMANDS, checks, staleListProblems, surfaceProblems, surfacesCheck } from "../../plugins/calmer/skills/calmer/scripts/commands/validate-release/skill-surfaces.mjs";
import { skillSurfacesChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/skill-surfaces.mjs";
import { declaresAllClients } from "../tools/gen/surfaces.mjs";
import { NO_SURFACE, SURFACES, USER_COMMANDS } from "./lib/surface-table.mjs";
import { REPO_ROOT } from "../seams/lib/tmp.mjs";

const ROOT = "/r";
const noSurfaceWords = NO_SURFACE.map((name) => name.replaceAll(" ", "-"));

function world({ disk = {}, dirs = {}, generated = {}, metas = {} } = {}) {
  const files = new Map(Object.entries(disk).map(([path, text]) => [join(ROOT, path), text]));
  const folders = new Map(Object.entries(dirs).map(([path, names]) => [join(ROOT, path), names]));
  const fsx = { exists: (path) => files.has(path) || folders.has(path), read: (path) => files.get(path), list: (path) => folders.get(path) ?? [] };
  return { root: ROOT, generated: new Map(Object.entries(generated)), metas: new Map(Object.entries(metas)), userCommands: [...USER_COMMANDS], noSurfaceWords, declaresAll: declaresAllClients, fsx };
}

const ALL = ["claude", "omp", "codex"];

test("a command with no surface and no surfaces none fails and names the command and the missing surfaces", () => {
  const problems = surfaceProblems(world({ metas: { frobnicate: { summary: "x" } } }));
  assert.deepEqual(problems, ["the command frobnicate lacks the claude, omp, codex surface and its meta does not say surfaces: none"]);
});

test("a command that lists only some of the three surfaces fails and names the missing ones", () => {
  assert.deepEqual(surfaceProblems(world({ metas: { half: { surfaces: ["claude", "omp"] } } })), ["the command half lacks the codex surface and its meta does not say surfaces: none"]);
});

test("surfaces none and all three pass, for a command of the table, a command family and a command that has no surface file", () => {
  const metas = { worktrees: { surfaces: "none" }, whole: { surfaces: ALL }, init: { surfaces: ALL }, "pr-check": { surfaces: "none" }, drift: { surfaces: "none" }, secrets: { surfaces: "none" } };
  const found = surfaceProblems(world({ metas, dirs: { "plugins/calmer/skills": ["calmer", "calmer-init", "calmer-whole"] } }));
  assert.deepEqual(found, []);
});

test("a command whose own meta says surfaces none and that is not on the list fails and names the command", () => {
  const problems = surfaceProblems(world({ metas: { sneaky: { surfaces: "none" }, worktrees: { surfaces: "none" } } }));
  assert.deepEqual(problems, ["the command sneaky says surfaces: none, but it is not on the list of commands without a surface"]);
});

test("every command of the list passes, and a name of the list with no command or with surfaces in its meta fails", () => {
  const none = Object.fromEntries(NO_SURFACE_COMMANDS.map((name) => [name, { surfaces: "none" }]));
  assert.deepEqual(surfaceProblems(world({ metas: none })), []);
  assert.deepEqual(staleListProblems(new Map(Object.entries(none))), []);
  const gone = Object.entries(none).filter(([name]) => name !== "adopt");
  assert.deepEqual(staleListProblems(new Map(gone)), ["adopt is on the list of commands without a surface, but no command of that name exists"]);
  const surfaced = new Map(Object.entries({ ...none, adopt: { surfaces: ALL } }));
  assert.deepEqual(staleListProblems(surfaced), ["adopt is on the list of commands without a surface, but its meta does not say surfaces: none"]);
});

test("the list names drift and secrets, holds no command of the surface table and stays sorted", () => {
  assert.ok(["drift", "secrets"].every((name) => NO_SURFACE_COMMANDS.includes(name)));
  assert.deepEqual(NO_SURFACE_COMMANDS.filter((name) => USER_COMMANDS.includes(name)), []);
  assert.deepEqual([...NO_SURFACE_COMMANDS], [...NO_SURFACE_COMMANDS].sort());
});

test("the surfaces check of a tree reports a command that opts out by itself and a name of the list whose command is gone", async () => {
  const generator = { generate: async () => new Map(), commandMetas: async () => new Map([["quiet", { surfaces: "none" }]]), declaresAllClients };
  const found = await surfacesCheck(ROOT, async () => ({ generator, table: { NO_SURFACE: [], USER_COMMANDS: [] } }));
  assert.ok(found.includes("the command quiet says surfaces: none, but it is not on the list of commands without a surface"));
  assert.ok(found.includes("adopt is on the list of commands without a surface, but no command of that name exists"));
});

test("a hidden flag, a user command, a command family or the name drift or secrets never replaces surfaces none or all three", () => {
  const metas = { shy: { hidden: true, surfaces: ["claude"] }, drift: { surfaces: ["claude"] }, secrets: {}, status: { surfaces: ["claude"] }, init: {}, "pr-check": {} };
  const missing = (surfaces) => `lacks the ${surfaces} surface and its meta does not say surfaces: none`;
  assert.deepEqual(surfaceProblems(world({ metas })), [
    `the command shy ${missing("omp, codex")}`,
    `the command drift ${missing("omp, codex")}`,
    `the command secrets ${missing("claude, omp, codex")}`,
    `the command status ${missing("omp, codex")}`,
    `the command init ${missing("claude, omp, codex")}`,
    `the command pr-check ${missing("claude, omp, codex")}`,
  ]);
});

test("a command with a bare meta fails even when its name used to be exempt as CLI-only", () => {
  const problems = surfaceProblems(world({ metas: { adopt: {}, probe: {}, "stack-status": {} } }));
  assert.deepEqual(problems.map((text) => text.split(" lacks ")[0]), ["the command adopt", "the command probe", "the command stack-status"]);
});

test("a generated file that is missing or stale fails and says to run the generator", () => {
  const problems = surfaceProblems(world({ generated: { "plugins/calmer/commands/init.md": "new\n", "plugins/calmer/commands/work.md": "w\n" }, disk: { "plugins/calmer/commands/init.md": "old\n" } }));
  assert.deepEqual(problems, ["plugins/calmer/commands/init.md differs from what the generator writes: run npm run gen", "plugins/calmer/commands/work.md is missing: run npm run gen"]);
});

test("drift, secrets and config guard have no surface file", () => {
  const disk = { "plugins/calmer/commands/secrets.md": "x", "plugins/calmer/skills/calmer-drift": "x" };
  assert.deepEqual(surfaceProblems(world({ disk })), ["plugins/calmer/skills/calmer-drift exists, but this command has no surface", "plugins/calmer/commands/secrets.md exists, but this command has no surface"]);
});

test("a second skills folder, a skill that is no surface and a helper subagent fail", () => {
  const dirs = { "plugins/calmer": ["skills", "codex-skills"], "plugins/calmer/skills": ["calmer", "calmer-ghost"], "plugins/calmer/agents": ["explorer.md", "other.md"] };
  const problems = surfaceProblems(world({ dirs }));
  assert.deepEqual(problems, [
    "plugins/calmer/codex-skills is a second skills folder; every Codex skill sits in plugins/calmer/skills",
    "plugins/calmer/skills/calmer-ghost is not the skill or a surface of a command",
    "plugins/calmer/agents/explorer.md is a helper subagent, and v2.0.0 ships none",
  ]);
  assert.deepEqual(surfaceProblems(world({ dirs: { "plugins/calmer/codex/skills": [] } })), ["plugins/calmer/codex/skills is a second skills folder; every Codex skill sits in plugins/calmer/skills"]);
});

test("the two checks of the real repository pass and every command file declares its meta in full", async () => {
  for (const check of checks) assert.deepEqual(await check.run(REPO_ROOT), [], check.name);
  const { commandMetas } = await import("../tools/gen/surfaces.mjs");
  for (const [name, meta] of await commandMetas(REPO_ROOT)) {
    assert.match(meta.description ?? "", /^[^\n]+$/, `${name} has no one-line description`);
    assert.equal(meta.summary, undefined, `${name} still exports summary`);
    assert.ok(meta.surfaces === "none" || Array.isArray(meta.surfaces), `${name} has no surfaces`);
    assert.ok(Array.isArray(meta.needs), `${name} has no needs`);
  }
});

test("the description of a surface in the table is the description in the meta of its command", async () => {
  const { commandMetas } = await import("../tools/gen/surfaces.mjs");
  const metas = await commandMetas(REPO_ROOT);
  const drifted = SURFACES.filter((entry) => metas.has(entry.name) && entry.description !== metas.get(entry.name).description).map((entry) => entry.name);
  assert.deepEqual(drifted, []);
});

test("doctor: a missing skill file fails, a missing quick reference and missing thin skills warn, a whole install is ok", () => {
  const files = new Set();
  const call = () => skillSurfacesChecks({ skillDir: "/p/skills/calmer", exists: (path) => files.has(path), read: () => (files.has("quick") ? "## Quick reference\n" : "nothing") });
  assert.equal(call()[0].level, "fail");
  files.add("/p/skills/calmer/SKILL.md");
  assert.deepEqual(call().map((row) => [row.id, row.level]), [["skill-quick-reference", "warn"], ["skill-surfaces", "warn"]]);
  files.add("quick");
  for (const name of USER_COMMANDS) files.add(`/p/skills/calmer-${name}/SKILL.md`);
  assert.deepEqual(call(), [{ id: "skill-surfaces", level: "ok", message: "the skill and the command skills are in place" }]);
  files.delete("/p/skills/calmer-merge/SKILL.md");
  assert.match(call()[0].message, /calmer-merge/);
});
