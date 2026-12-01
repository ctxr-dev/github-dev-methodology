import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { tempDir } from "./lib/files.mjs";
import { REPO, load } from "./lib/load.mjs";

const { workItemsChecks } = await load("core/doctor-checks/work-items.mjs");
const { checks } = await load("commands/validate-release/work-items.mjs");

test("the doctor check is silent for other trackers and warns when the GitHub store is missing", () => {
  assert.equal(workItemsChecks({ trackerKind: "none" })[0].level, "ok");
  assert.equal(workItemsChecks({ trackerKind: "github", workItems: null })[0].level, "warn");
  assert.equal(workItemsChecks({ trackerKind: "github", workItems: {} })[0].level, "ok");
});

test("every release check passes on this repository", async () => {
  for (const check of checks) assert.deepEqual(await check.run(REPO), [], check.name);
});

test("the release checks fail on a root without the files and on a broken document", async () => {
  const empty = tempDir("wi-root-");
  for (const check of checks) assert.ok((await check.run(empty)).length > 0, check.name);
  const root = tempDir("wi-root-");
  const dir = join(root, "plugins/calmer/skills/calmer/assets/documents/work-items");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "broken.graphql"), "query Q { a { b }");
  const found = await checks.find((check) => check.name === "work-items documents").run(root);
  assert.deepEqual(found, ["broken.graphql has unbalanced braces"]);
});
