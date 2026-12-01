import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { SinkError, removeProofTree } from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { tmpDir } from "./lib/tmp.mjs";

function proofTree(home, name = "run-1") {
  const dir = join(home, "contrib", "proof", name);
  mkdirSync(join(dir, "nested", "deeper"), { recursive: true });
  writeFileSync(join(dir, "a.txt"), "a");
  writeFileSync(join(dir, "nested", "deeper", "b.txt"), "b");
  return dir;
}

const refuses = (home, path) => assert.throws(() => removeProofTree(home, path), (error) => error instanceof SinkError, String(path));

test("a tree strictly inside the proof folder is removed completely", (t) => {
  const home = tmpDir(t);
  const dir = proofTree(home);
  const sibling = proofTree(home, "run-2");
  assert.deepEqual(removeProofTree(home, dir), { removed: true });
  assert.equal(existsSync(dir), false);
  assert.equal(existsSync(sibling), true);
  assert.equal(existsSync(join(home, "contrib", "proof")), true);
});

test("a read-only file inside the tree does not stop the removal", (t) => {
  const home = tmpDir(t);
  const dir = proofTree(home);
  chmodSync(join(dir, "a.txt"), 0o444);
  assert.equal(removeProofTree(home, dir).removed, true);
  assert.equal(existsSync(dir), false);
});

test("a tree that is already gone answers removed false and is not an error", (t) => {
  const home = tmpDir(t);
  mkdirSync(join(home, "contrib", "proof"), { recursive: true });
  assert.deepEqual(removeProofTree(home, join(home, "contrib", "proof", "gone")), { removed: false });
});

test("the proof folder itself, the contrib folder and the home are refused and stay whole", (t) => {
  const home = tmpDir(t);
  const dir = proofTree(home);
  for (const bad of [join(home, "contrib", "proof"), join(home, "contrib"), home, `${join(home, "contrib", "proof")}/`]) refuses(home, bad);
  assert.equal(existsSync(join(dir, "a.txt")), true);
});

test("a path outside the proof folder is refused, including one that climbs out with dots and a sibling with a shared prefix", (t) => {
  const home = tmpDir(t);
  proofTree(home);
  const outside = join(home, "state", "keep");
  mkdirSync(outside, { recursive: true });
  const lookalike = join(home, "contrib", "proof-other", "x");
  mkdirSync(lookalike, { recursive: true });
  const elsewhere = tmpDir(t, "elsewhere-");
  for (const bad of [outside, lookalike, elsewhere, join(home, "contrib", "proof", "..", "..", "state", "keep"), join(home, "contrib", "other")]) refuses(home, bad);
  assert.equal(existsSync(outside), true);
  assert.equal(existsSync(lookalike), true);
  assert.equal(existsSync(elsewhere), true);
});

test("a relative path, an empty path and a non-string are refused", (t) => {
  const home = tmpDir(t);
  proofTree(home);
  for (const bad of ["contrib/proof/run-1", "run-1", "", undefined, null, 7]) refuses(home, bad);
  assert.throws(() => removeProofTree("relative/home", "/x"), (error) => error instanceof SinkError);
});

test("a symlink as the target is refused and its destination is untouched", (t) => {
  const home = tmpDir(t);
  const keep = tmpDir(t, "keep-");
  writeFileSync(join(keep, "precious.txt"), "precious");
  mkdirSync(join(home, "contrib", "proof"), { recursive: true });
  const link = join(home, "contrib", "proof", "link");
  symlinkSync(keep, link);
  refuses(home, link);
  assert.equal(readFileSync(join(keep, "precious.txt"), "utf8"), "precious");
  assert.equal(existsSync(link), true);
});

test("a symlink on the way to the target is refused: a linked proof folder, a linked contrib folder and a linked parent", (t) => {
  const keep = tmpDir(t, "keep-");
  mkdirSync(join(keep, "victim"), { recursive: true });
  writeFileSync(join(keep, "victim", "precious.txt"), "precious");

  const linkedProof = tmpDir(t);
  mkdirSync(join(linkedProof, "contrib"));
  symlinkSync(keep, join(linkedProof, "contrib", "proof"));
  refuses(linkedProof, join(linkedProof, "contrib", "proof", "victim"));

  const linkedContrib = tmpDir(t);
  mkdirSync(join(keep, "proof"), { recursive: true });
  mkdirSync(join(keep, "proof", "victim"), { recursive: true });
  symlinkSync(keep, join(linkedContrib, "contrib"));
  refuses(linkedContrib, join(linkedContrib, "contrib", "proof", "victim"));

  const linkedParent = tmpDir(t);
  mkdirSync(join(linkedParent, "contrib", "proof"), { recursive: true });
  symlinkSync(keep, join(linkedParent, "contrib", "proof", "hop"));
  refuses(linkedParent, join(linkedParent, "contrib", "proof", "hop", "victim"));

  assert.equal(readFileSync(join(keep, "victim", "precious.txt"), "utf8"), "precious");
});

test("a symlink inside the tree is removed as a link and never followed", (t) => {
  const home = tmpDir(t);
  const keep = tmpDir(t, "keep-");
  writeFileSync(join(keep, "precious.txt"), "precious");
  const dir = proofTree(home);
  symlinkSync(keep, join(dir, "nested", "to-keep"));
  symlinkSync(join(keep, "precious.txt"), join(dir, "to-file"));
  assert.equal(removeProofTree(home, dir).removed, true);
  assert.equal(existsSync(dir), false);
  assert.equal(readFileSync(join(keep, "precious.txt"), "utf8"), "precious");
});

test("a file as the target is refused because only a tree is removed", (t) => {
  const home = tmpDir(t);
  const dir = proofTree(home);
  refuses(home, join(dir, "a.txt"));
  assert.equal(existsSync(join(dir, "a.txt")), true);
});

test("the home may itself be reached through a symlink", (t) => {
  const real = tmpDir(t);
  const parent = tmpDir(t, "alias-");
  const alias = join(parent, "home");
  symlinkSync(real, alias);
  const dir = proofTree(real);
  const viaAlias = join(alias, "contrib", "proof", "run-1");
  assert.equal(removeProofTree(alias, viaAlias).removed, true);
  assert.equal(existsSync(dir), false);
});
