import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { SCRIPTS } from "./lib/world.mjs";

const COMMANDS = ["pr-read", "pr-round"];

for (const name of COMMANDS) {
  test(`the meta of ${name} has a one-line description, no surface of its own and the GitHub need`, async () => {
    const { meta } = await import(pathToFileURL(join(SCRIPTS, "commands", `${name}.mjs`)).href);
    assert.match(meta.description, /^[^\n]+$/);
    assert.equal(meta.summary, undefined);
    assert.equal(meta.surfaces, "none");
    assert.deepEqual(meta.needs, ["github"]);
    assert.equal(typeof meta.usage, "string");
  });
}
