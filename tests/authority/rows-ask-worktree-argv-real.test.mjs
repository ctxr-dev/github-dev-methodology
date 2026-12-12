import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { test } from "node:test";
import { FIND_EXEC, RM_PREFIX, RSYNC_TRAILING_VALUE } from "./fence-cases.mjs";

const available = (program) => spawnSync(program, ["--version"], { encoding: "utf8" }).error === undefined;

function newArena() {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "r5wt-fence-")));
  const root = join(base, "wt", "a");
  for (const folder of [root, join(base, "empty"), join(base, "out"), join(base, "wt", "other")]) mkdirSync(folder, { recursive: true });
  writeFileSync(join(root, "keep.txt"), "x\n");
  return { base, root, empty: join(base, "empty"), elsewhere: join(base, "out"), other: join(base, "wt", "other"), parent: dirname(root), leaf: basename(root) };
}

function readsLongRm() {
  const paths = newArena();
  spawnSync("rm", ["--recurs", "-f", paths.root], { stdio: "ignore" });
  const works = !existsSync(paths.root);
  rmSync(paths.base, { recursive: true, force: true });
  return works;
}

function assertDestroys(t, cases, program, effects) {
  for (const { id, command } of cases.filter((entry) => effects.includes(entry.effect))) {
    const paths = newArena();
    t.after(() => rmSync(paths.base, { recursive: true, force: true }));
    const text = command(paths);
    const ran = spawnSync("sh", ["-c", text], { cwd: paths.base, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    assert.equal(existsSync(join(paths.root, "keep.txt")), false, `${program} ${id}: ${text}: status ${ran.status}: ${ran.stderr}`);
  }
}

test("R5-WT-2: every rsync spelling the fence must judge really empties the destination folder", { skip: !available("rsync") && "rsync is not installed" }, (t) => {
  assertDestroys(t, RSYNC_TRAILING_VALUE, "rsync", ["destroyed"]);
});

test("R5-WT-3: every rm spelling the fence must judge really removes the folder, where rm reads long options", { skip: !readsLongRm() && "rm does not read long options" }, (t) => {
  assertDestroys(t, RM_PREFIX, "rm", ["long-rm"]);
});

test("R5-WT-4: every find exec spelling the fence must judge really removes or moves the folder", { skip: !(available("find") && available("rsync")) && "find or rsync is not installed" }, (t) => {
  assertDestroys(t, FIND_EXEC, "find", readsLongRm() ? ["destroyed", "long-rm"] : ["destroyed"]);
});
