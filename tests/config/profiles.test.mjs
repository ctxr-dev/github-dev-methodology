import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { customProfileUsage, doctorChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/config-registry.mjs";
import { BUILT_IN_PROFILES, ProfileError, checkProfile, loadCustomProfiles, loadProfiles } from "../../plugins/calmer/skills/calmer/scripts/core/registry/profiles.mjs";
import { SKILL_DIR, layerDoc, read, world, write } from "./lib/world.mjs";

const dir = join(SKILL_DIR, "assets/profiles");
const builtIn = () => loadProfiles(dir);

test("the seven built-in profiles load and validate", () => {
  const profiles = builtIn();
  assert.deepEqual([...profiles.keys()].sort(), [...BUILT_IN_PROFILES].sort());
  assert.deepEqual([...BUILT_IN_PROFILES].sort(), ["branches-only", "flow", "initiative-roadmap", "oss-tracking", "pr-only", "scrum", "solo"]);
  assert.deepEqual(readdirSync(dir).filter((name) => name.endsWith(".json")).sort(), BUILT_IN_PROFILES.map((id) => `${id}.json`).sort());
  for (const profile of profiles.values()) assert.deepEqual(checkProfile(profile, profile.id), [], profile.id);
});

test("branches-only uses no tracker and no change host and reads and writes no issues or pull requests", () => {
  const profile = builtIn().get("branches-only");
  assert.equal(profile.name, "Branches and worktrees only");
  assert.deepEqual(profile.uses, []);
  assert.equal(profile.tracker, "none");
  assert.deepEqual(profile.levels, []);
  assert.match(profile.inertReasons.review, /this profile does not use reviews/);
});

test("the other profiles follow the profile data", () => {
  const profiles = builtIn();
  const flow = profiles.get("flow");
  assert.deepEqual(flow.optionalLevels, ["Epic"]);
  assert.deepEqual(flow.acceptedDepths, [2, 3]);
  assert.ok(flow.types.includes("Feature") && flow.types.includes("Bug") && flow.types.includes("Task"));
  const scrum = profiles.get("scrum");
  assert.deepEqual(scrum.levels, ["Epic", "Story", "Task"]);
  assert.equal(scrum.iteration, "projects-v2");
  assert.equal(scrum.milestones, "optional-release");
  assert.equal(profiles.get("oss-tracking").checklistPrimary, true);
  assert.equal(profiles.get("oss-tracking").subIssues, "optional");
  assert.equal(profiles.get("pr-only").tracker, "other");
  assert.ok(profiles.get("pr-only").uses.includes("change-host") && !profiles.get("pr-only").uses.includes("work-items"));
  assert.ok(profiles.get("initiative-roadmap").levels.includes("Initiative"));
});

test("the hierarchy rules cap the size of a tree in every profile that has a tracker", () => {
  for (const profile of builtIn().values()) {
    if (profile.levels.length === 0) continue;
    assert.deepEqual(profile.sizes.children, { target: 10, warn: 25, fail: 90 }, profile.id);
    assert.deepEqual(profile.sizes.weeks, { epic: 6, feature: 2, task: 1 }, profile.id);
    assert.deepEqual([profile.sizes.depthCap, profile.sizes.depthCapWithoutInitiative], [4, 3], profile.id);
  }
});

test("the profile schema refuses a missing field, an unknown field and a malformed value", () => {
  const good = builtIn().get("flow");
  assert.deepEqual(checkProfile(good, "flow"), []);
  const { uses, ...without } = good;
  assert.match(checkProfile(without, "p").join("\n"), /uses/);
  assert.match(checkProfile({ ...good, extra: 1 }, "p").join("\n"), /extra/);
  assert.match(checkProfile({ ...good, id: "Bad Id" }, "p").join("\n"), /id/);
  assert.match(checkProfile({ ...good, tracker: "jira" }, "p").join("\n"), /tracker/);
  assert.match(checkProfile({ ...good, sizes: { ...good.sizes, children: { target: 10 } } }, "p").join("\n"), /children/);
  assert.match(checkProfile({ ...good, flags: { "x.y": "yes" } }, "p").join("\n"), /flags/);
  assert.match(checkProfile(null, "p").join("\n"), /object/);
});

const custom = (id) => ({ ...builtIn().get("flow"), id, name: `Custom ${id}` });

test("a custom profile lives in the global or organization layer and loads under the same schema", (t) => {
  const ctx = world(t);
  write(join(ctx.home, "profiles/mine.json"), custom("mine"));
  write(join(ctx.home, "orgs/github.com/acme/profiles/team.json"), custom("team"));
  const loaded = loadCustomProfiles({ home: ctx.home, builtIn: builtIn() });
  assert.deepEqual([...loaded.keys()].sort(), ["mine", "team"]);
  assert.equal(loaded.get("team").layer, "org:github.com/acme");
  assert.equal(loaded.get("mine").layer, "global");
});

test("a custom profile that reuses a built-in id is rejected with a message naming the id", (t) => {
  const ctx = world(t);
  write(join(ctx.home, "profiles/anything.json"), custom("flow"));
  assert.throws(() => loadCustomProfiles({ home: ctx.home, builtIn: builtIn() }), (error) => error instanceof ProfileError && error.message.includes("flow") && /built-in/.test(error.message));
  const org = world(t);
  write(join(org.home, "orgs/github.com/acme/profiles/solo.json"), custom("solo"));
  assert.throws(() => loadCustomProfiles({ home: org.home, builtIn: builtIn() }), /solo/);
});

test("a custom profile with a bad shape or a duplicate id is refused", (t) => {
  const bad = world(t);
  write(join(bad.home, "profiles/mine.json"), { ...custom("mine"), tracker: "jira" });
  assert.throws(() => loadCustomProfiles({ home: bad.home, builtIn: builtIn() }), /mine\.json.*tracker|tracker/);
  const twice = world(t);
  write(join(twice.home, "profiles/mine.json"), custom("mine"));
  write(join(twice.home, "orgs/github.com/acme/profiles/mine.json"), custom("mine"));
  assert.throws(() => loadCustomProfiles({ home: twice.home, builtIn: builtIn() }), /mine/);
  assert.equal(loadCustomProfiles({ home: world(t).home, builtIn: builtIn() }).size, 0);
});

test("doctor lists the repositories that use each custom profile", (t) => {
  const ctx = world(t);
  write(join(ctx.home, "profiles/mine.json"), custom("mine"));
  write(join(ctx.home, "repos/github.com/acme/widgets/config.json"), layerDoc("repo:github.com/acme/widgets", { profile: "mine" }, { active: true }));
  write(join(ctx.home, "repos/github.com/acme/gadgets/config.json"), layerDoc("repo:github.com/acme/gadgets", { profile: "flow" }, { active: true }));
  write(join(ctx.home, "repos/github.com/acme/tools/config.json"), layerDoc("repo:github.com/acme/tools", { profile: "mine" }, { active: true }));
  const checks = customProfileUsage({ home: ctx.home, builtIn: builtIn() });
  assert.deepEqual(checks, [{ id: "custom-profile-mine", level: "ok", message: "custom profile mine is used by github.com/acme/tools, github.com/acme/widgets" }]);
  assert.deepEqual(customProfileUsage({ home: world(t).home, builtIn: builtIn() }), []);
  write(join(ctx.home, "profiles/flow.json"), custom("flow"));
  const broken = customProfileUsage({ home: ctx.home, builtIn: builtIn() });
  assert.equal(broken.length, 1);
  assert.equal(broken[0].level, "fail");
  assert.match(broken[0].message, /flow/);
  assert.deepEqual(read(join(ctx.home, "profiles/mine.json")).id, "mine");
});

test("doctor counts a custom profile chosen in the global or the organization layer for each activated repository that inherits it", (t) => {
  const ctx = world(t);
  write(join(ctx.home, "profiles/mine.json"), custom("mine"));
  write(join(ctx.home, "config.json"), layerDoc("global", { profile: "mine" }));
  write(join(ctx.home, "orgs/github.com/other/config.json"), layerDoc("org:github.com/other", { profile: "flow" }));
  write(join(ctx.home, "repos/github.com/acme/widgets/config.json"), layerDoc("repo:github.com/acme/widgets", {}, { active: true }));
  write(join(ctx.home, "repos/github.com/acme/tools/config.json"), layerDoc("repo:github.com/acme/tools", {}, { active: true }));
  write(join(ctx.home, "repos/github.com/other/gadgets/config.json"), layerDoc("repo:github.com/other/gadgets", {}, { active: true }));
  write(join(ctx.home, "repos/github.com/acme/idle/config.json"), layerDoc("repo:github.com/acme/idle", {}, { active: false }));
  assert.deepEqual(customProfileUsage({ home: ctx.home, builtIn: builtIn() }), [{ id: "custom-profile-mine", level: "ok", message: "custom profile mine is used by github.com/acme/tools, github.com/acme/widgets" }]);
});

test("doctor names a layer it cannot read, so a profile that the layer chose is not missed in silence", (t) => {
  const ctx = world(t);
  write(join(ctx.home, "profiles/mine.json"), custom("mine"));
  write(join(ctx.home, "repos/github.com/acme/widgets/config.json"), "{ not json");
  const lines = customProfileUsage({ home: ctx.home, builtIn: builtIn() });
  assert.deepEqual(lines.map((line) => line.id), ["custom-profile-mine", "unreadable-layer-github.com/acme/widgets"]);
  assert.equal(lines[1].level, "warn");
  assert.match(lines[1].message, /github\.com\/acme\/widgets.*could not be read/);
});

test("doctorChecks lists the custom profiles like the bridge did, is silent without a home and turns a broken profile into a fail line", (t) => {
  const assetsDir = join(SKILL_DIR, "assets");
  assert.deepEqual(doctorChecks({ home: null, assetsDir }), []);
  const ctx = world(t);
  assert.deepEqual(doctorChecks({ home: ctx.home, assetsDir }), []);
  write(join(ctx.home, "profiles/mine.json"), custom("mine"));
  write(join(ctx.home, "repos/github.com/acme/widgets/config.json"), layerDoc("repo:github.com/acme/widgets", { profile: "mine" }, { active: true }));
  assert.deepEqual(doctorChecks({ home: ctx.home, assetsDir }), [{ id: "custom-profile-mine", level: "ok", message: "custom profile mine is used by github.com/acme/widgets" }]);
  write(join(ctx.home, "profiles/flow.json"), custom("flow"));
  const [broken] = doctorChecks({ home: ctx.home, assetsDir });
  assert.deepEqual([broken.id, broken.level], ["custom-profiles", "fail"]);
});

test("doctorChecks warns once per layer that holds an unknown key and stays silent for a clean layer", (t) => {
  const assetsDir = join(SKILL_DIR, "assets");
  const ctx = world(t);
  const layersRead = { layers: [{ v: 2, scope: "global", set: {}, ignored: ["nope.key", "other.key"] }, { v: 2, scope: "org:github.com/acme", set: {}, ignored: [] }], error: null };
  const lines = doctorChecks({ home: ctx.home, assetsDir, layersRead });
  assert.deepEqual(lines, [{ id: "ignored-keys-global", level: "warn", message: "layer global holds the unknown keys nope.key, other.key, which are ignored: fix or remove them in its file" }]);
  assert.deepEqual(doctorChecks({ home: ctx.home, assetsDir, layersRead: { layers: [], error: null } }), []);
});
