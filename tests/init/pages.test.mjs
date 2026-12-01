import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { liveCategories } from "../../plugins/calmer/skills/calmer/scripts/core/init/categories.mjs";
import { pages } from "../../plugins/calmer/skills/calmer/scripts/core/init/pages.mjs";
import { BUILT_IN_PROFILES, loadProfiles } from "../../plugins/calmer/skills/calmer/scripts/core/registry/profiles.mjs";
import { SKILL_DIR } from "../seams/lib/tmp.mjs";
import { fixtureRows } from "./lib/rows.mjs";

const profiles = loadProfiles(join(SKILL_DIR, "assets/profiles"));
const liveFor = (id) => liveCategories(fixtureRows(), profiles.get(id).uses);
const ids = (page) => page.map((entry) => entry.id);

test("branches-only lists five categories and every other built-in profile lists seven", () => {
  assert.equal(liveFor("branches-only").length, 5);
  for (const id of BUILT_IN_PROFILES.filter((name) => name !== "branches-only")) assert.equal(liveFor(id).length, 7, id);
});

test("a category whose every row needs a missing capability is hidden", () => {
  const hidden = ids(liveFor("branches-only").map((category) => ({ id: category.id })));
  assert.ok(!hidden.includes("review") && !hidden.includes("task-quality"));
});

test("page 1 holds the same four options on every built-in profile at a limit of 4", () => {
  for (const id of BUILT_IN_PROFILES) assert.deepEqual(ids(pages(liveFor(id), { limit: 4 })[0]), ["keep", "permissions", "pull-requests", "more"], id);
});

test("a three-option client moves Pull requests to page 2", () => {
  for (const id of BUILT_IN_PROFILES) {
    const result = pages(liveFor(id), { limit: 3 });
    assert.deepEqual(ids(result[0]), ["keep", "permissions", "more"], id);
    assert.ok(result.slice(1).some((page) => ids(page).includes("pull-requests")), id);
  }
});

test("later pages keep menu order, every category appears once and More choices ends every page but the last", () => {
  const live = liveFor("flow");
  for (const limit of [3, 4, 5]) {
    const result = pages(live, { limit });
    const listed = result.flatMap((page) => ids(page).filter((entry) => entry !== "more" && entry !== "keep"));
    assert.deepEqual([...listed].sort(), live.map((category) => category.id).sort());
    result.forEach((page, index) => {
      assert.ok(page.length <= limit);
      assert.equal(ids(page).includes("more"), index < result.length - 1);
    });
  }
});

test("OMP shows one list with no More choices, and a limit under 3 is refused", () => {
  const result = pages(liveFor("flow"), { limit: Infinity });
  assert.equal(result.length, 1);
  assert.deepEqual(ids(result[0]).slice(0, 1), ["keep"]);
  assert.ok(!ids(result[0]).includes("more"));
  assert.throws(() => pages(liveFor("flow"), { limit: 2 }), RangeError);
});
