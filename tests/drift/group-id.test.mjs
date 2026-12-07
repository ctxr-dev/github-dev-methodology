import assert from "node:assert/strict";
import { test } from "node:test";
import { GROUP_ID, applyResults, emptyState } from "../../plugins/calmer/skills/calmer/scripts/core/drift/state.mjs";
import { NOW, broken, passing, row } from "./lib/rows.mjs";

const SHAPES = [
  broken(row({ id: "gh.api-options" })),
  broken(row({ id: "github.rest-versions", surface: "github", kind: "rest" })),
  broken(row({ id: "secrets.pattern-data", surface: "secrets", kind: "data" })),
  broken(row({ id: "claude.hook-payload", surface: "claude", kind: "events" })),
];

test("the group id pattern accepts every id the state mints, for a versioned tool and for a row with no version", () => {
  const state = emptyState();
  applyResults(state, [passing(row({ id: "gh.version", lock: false }), "2.110.0"), ...SHAPES], NOW);
  const minted = Object.keys(state.groups).sort();
  assert.deepEqual(minted, ["claude@unknown", "gh@2.110.0", "github@api", "secrets@data"]);
  for (const id of minted) assert.match(id, GROUP_ID, id);
});

test("the group id pattern refuses a path, a missing part, an upper-case tool, a second at sign and a line break", () => {
  for (const bad of ["", "gh", "@2.1.0", "gh@", "Gh@2.1.0", "../x@1", "gh@1/2", "gh@../x", "gh@1@2", "gh@2 .1", "gh@1\n", "gh@1\ngh@2"]) {
    assert.doesNotMatch(bad, GROUP_ID, JSON.stringify(bad));
  }
});
