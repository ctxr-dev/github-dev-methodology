import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { captureRepo, changedPaths, homeProblems, readOrigin, snapshot } from "../../../tests/helpers/footprint.mjs";

export function watchRepo(dir, what = "the user repository") {
  const before = captureRepo(dir);
  return {
    changes: () => changedPaths(before.files, captureRepo(dir).files),
    assertUntouched: () => assert.deepEqual(changedPaths(before.files, captureRepo(dir).files), [], `${what} changed`),
  };
}

export function watchUpstream(world, bare) {
  const before = readOrigin(world.git, bare).refs;
  return {
    refs: () => readOrigin(world.git, bare).refs,
    assertUntouched: () => assert.deepEqual(readOrigin(world.git, bare).refs, before, "the upstream refs changed"),
  };
}

export const homePaths = (home) => [...snapshot(home).keys()];

export const underClones = (home) => existsSync(join(home, "clones"));

export const underContrib = (home) => existsSync(join(home, "contrib"));

export function assertHomeBeforeYes(home) {
  assert.equal(underClones(home), false, "the managed clone exists before the yes at contribute start");
  assert.equal(underContrib(home), false, "a contrib folder exists before the yes at contribute start");
}

export function assertHomeWithinTree(home) {
  assert.deepEqual(homeProblems(home), [], "the Calmer home holds paths outside its tree");
}
