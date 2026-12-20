import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { checkPrivateStrings } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/private-strings.mjs";
import { put, world } from "./lib/checks-world.mjs";

const kinds = (ports, text) => checkPrivateStrings(ports, [{ place: "diff", text }]).hits.map((hit) => hit.kind);
const seedRepository = (home, owner, repo) => put(join(home, "repos", "github.com", owner, repo, "marker"), "");

test("a name of six or more characters is found when a digit, an underscore, a dot or a hyphen is glued to it", (t) => {
  const w = world(t, { user: "patricia" });
  for (const text of ["patricia9", "patricia2024", "9patricia", "patricia_old", "old_patricia", "x-patricia-y", "patricia.internal", "FIX-3-Patricia", "PATRICIA2"]) {
    assert.deepEqual(kinds(w.ports, text), ["user-name"], text);
  }
});

test("a name glued to a letter stays unfound, which the stated limit says", (t) => {
  const w = world(t, { user: "patricia" });
  for (const text of ["patriciaville", "xpatricia", "patricias", "xpatriciax", "PATRICIAs"]) assert.deepEqual(kinds(w.ports, text), [], text);
});

test("an owner and a repository of six or more characters are found with a digit glued to them", (t) => {
  const w = world(t);
  seedRepository(w.home, "acme-corp", "payroll-service");
  assert.deepEqual(kinds(w.ports, "payroll-service2"), ["repository"]);
  assert.deepEqual(kinds(w.ports, "acme-corp9"), ["owner"]);
  assert.deepEqual(kinds(w.ports, "payroll-servicex"), []);
});

test("a name of five or fewer characters is still not looked for, with or without glue", (t) => {
  const w = world(t, { user: "pat" });
  seedRepository(w.home, "acme", "web");
  for (const text of ["pat9", "pat_old", "acme2", "web3"]) assert.deepEqual(kinds(w.ports, text), [], text);
});

test("the old name of the upstream project is public, glued or not, while the upstream owner stays public too", (t) => {
  const w = world(t);
  const formerName = ["github", "dev", "methodology"].join("-");
  seedRepository(w.home, "ctxr-dev", formerName);
  for (const text of [formerName, `ctxr-dev/${formerName}`, `the ${formerName} plugin`]) assert.deepEqual(kinds(w.ports, text), [], text);
});
