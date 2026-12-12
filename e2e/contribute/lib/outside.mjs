import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { relative } from "node:path";
import { changedPaths, snapshot } from "../../../tests/helpers/footprint.mjs";

const CALMER_HOME = /^\.calmer(\/|$)/;
const ROOTS = Object.freeze(["home", "xdgConfig", "xdgData", "xdgState", "xdgCache", "claude", "codex", "omp", "ghConfig"]);

const within = (path, folder) => path === folder || path.startsWith(`${folder}/`);
const isAncestorFolder = (path, kind, folder) => kind === "d" && folder.startsWith(`${path}/`);

function take(world, worktreeTree) {
  const { dirs } = world.sandbox;
  const folder = relative(world.account, worktreeTree);
  const exempt = (path, kind) => CALMER_HOME.test(path) || within(path, folder) || isAncestorFolder(path, kind, folder);
  const trees = Object.fromEntries(ROOTS.map((name) => [name, snapshot(dirs[name])]));
  const account = new Map([...snapshot(world.account)].filter(([path, kind]) => !exempt(path, kind)));
  return { trees: { ...trees, account }, gitConfig: readFileSync(dirs.gitConfig, "utf8") };
}

export function watchOutsideHome(world, worktreeTree) {
  const before = take(world, worktreeTree);
  return {
    assertUntouched() {
      const after = take(world, worktreeTree);
      for (const name of Object.keys(before.trees)) assert.deepEqual(changedPaths(before.trees[name], after.trees[name]), [], `${name} changed outside the Calmer home`);
      assert.equal(after.gitConfig, before.gitConfig, "the global git config changed");
    },
  };
}
