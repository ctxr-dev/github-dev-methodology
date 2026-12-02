import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { changedPaths, snapshot } from "../../../tests/helpers/footprint.mjs";

const CALMER_HOME = /^\.calmer(\/|$)/;
const ROOTS = Object.freeze(["home", "xdgConfig", "xdgData", "xdgState", "xdgCache", "claude", "codex", "omp", "ghConfig"]);

function take(world) {
  const { dirs } = world.sandbox;
  const trees = Object.fromEntries(ROOTS.map((name) => [name, snapshot(dirs[name])]));
  const account = new Map([...snapshot(world.account)].filter(([path]) => !CALMER_HOME.test(path)));
  return { trees: { ...trees, account }, gitConfig: readFileSync(dirs.gitConfig, "utf8") };
}

export function watchOutsideHome(world) {
  const before = take(world);
  return {
    assertUntouched() {
      const after = take(world);
      for (const name of Object.keys(before.trees)) assert.deepEqual(changedPaths(before.trees[name], after.trees[name]), [], `${name} changed outside the Calmer home`);
      assert.equal(after.gitConfig, before.gitConfig, "the global git config changed");
    },
  };
}
