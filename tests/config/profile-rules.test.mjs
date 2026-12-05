import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { checkProfile, loadCustomProfiles, loadProfiles } from "../../plugins/calmer/skills/calmer/scripts/core/registry/profiles.mjs";
import { SKILL_DIR, world, write } from "./lib/world.mjs";

const builtIn = () => loadProfiles(join(SKILL_DIR, "assets/profiles"));
const idsWith = (field) => [...builtIn().values()].filter((profile) => profile[field] === true).map((profile) => profile.id).sort();

test("flow, solo and scrum set the issue Status from the verdict and no other built-in profile does", () => {
  assert.deepEqual(idsWith("statusFromVerdict"), ["flow", "scrum", "solo"]);
});

test("only scrum keeps a merged row In review until the sprint review", () => {
  assert.deepEqual(idsWith("keepMergedInReview"), ["scrum"]);
});

test("every built-in profile that writes a Status uses the change host and the work items", () => {
  for (const profile of builtIn().values()) {
    if (profile.statusFromVerdict !== true) continue;
    assert.ok(profile.uses.includes("change-host") && profile.uses.includes("work-items"), profile.id);
  }
});

test("the two rule fields are plain true or false", () => {
  const scrum = builtIn().get("scrum");
  assert.deepEqual(checkProfile(scrum, "scrum"), []);
  assert.match(checkProfile({ ...scrum, statusFromVerdict: "yes" }, "p").join("\n"), /statusFromVerdict must be true or false/);
  assert.match(checkProfile({ ...scrum, keepMergedInReview: 1 }, "p").join("\n"), /keepMergedInReview must be true or false/);
});

test("a profile cannot keep merged rows In review unless it writes the Status", () => {
  const scrum = builtIn().get("scrum");
  assert.match(checkProfile({ ...scrum, statusFromVerdict: false }, "p").join("\n"), /keepMergedInReview needs statusFromVerdict/);
  const { statusFromVerdict, ...absent } = scrum;
  assert.match(checkProfile(absent, "p").join("\n"), /keepMergedInReview needs statusFromVerdict/);
  assert.deepEqual(checkProfile({ ...absent, keepMergedInReview: false }, "p"), []);
});

test("a profile cannot write a Status without the change host and the work items", () => {
  const flow = builtIn().get("flow");
  assert.match(checkProfile({ ...flow, uses: ["change-host"] }, "p").join("\n"), /statusFromVerdict needs work-items/);
  assert.match(checkProfile({ ...flow, uses: ["work-items"] }, "p").join("\n"), /statusFromVerdict needs change-host/);
  assert.deepEqual(checkProfile({ ...flow, statusFromVerdict: false, uses: [] }, "p"), []);
});

test("a custom profile carries the rules under the same checks", (t) => {
  const ctx = world(t);
  write(join(ctx.home, "profiles/sprints.json"), { ...builtIn().get("scrum"), id: "sprints", name: "Sprints" });
  const loaded = loadCustomProfiles({ home: ctx.home, builtIn: builtIn() });
  assert.equal(loaded.get("sprints").keepMergedInReview, true);
  assert.equal(loaded.get("sprints").statusFromVerdict, true);
  write(join(ctx.home, "profiles/broken.json"), { ...builtIn().get("scrum"), id: "broken", name: "Broken", statusFromVerdict: false });
  assert.throws(() => loadCustomProfiles({ home: ctx.home, builtIn: builtIn() }), /keepMergedInReview needs statusFromVerdict/);
});
