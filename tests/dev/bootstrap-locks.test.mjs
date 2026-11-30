import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { REPO_ROOT } from "../gate/helpers.mjs";

const TOOLS = [
  { folder: "openspec", name: "@fission-ai/openspec", bin: "openspec" },
  { folder: "skills", name: "skills", bin: "skills" },
];

const readJson = (path) => JSON.parse(readFileSync(join(REPO_ROOT, path), "utf8"));
const pinned = () => readJson("openspec/pin.json");

for (const { folder, name } of TOOLS) {
  test(`the ${folder} lock folder pins ${name} at the version of openspec/pin.json`, () => {
    const version = pinned()[folder];
    assert.match(version, /^\d+\.\d+\.\d+$/);
    const manifest = readJson(`tests/tools/${folder}/package.json`);
    assert.equal(manifest.private, true);
    assert.deepEqual(manifest.dependencies, { [name]: version });
    const lock = readJson(`tests/tools/${folder}/package-lock.json`);
    assert.equal(lock.lockfileVersion, 3);
    assert.equal(lock.packages[`node_modules/${name}`].version, version);
    assert.ok(lock.packages[`node_modules/${name}`].integrity.startsWith("sha512-"));
  });

  test(`the ${folder} lock resolves every package from the npm registry, with an integrity hash`, () => {
    const { packages } = readJson(`tests/tools/${folder}/package-lock.json`);
    const installed = Object.entries(packages).filter(([path]) => path !== "");
    assert.ok(installed.length > 0);
    for (const [path, entry] of installed) {
      assert.match(entry.resolved ?? "", /^https:\/\/registry\.npmjs\.org\//, path);
      assert.match(entry.integrity ?? "", /^sha512-/, path);
    }
  });
}

test("the lock folders hold the two files and no hand-written script or source", () => {
  for (const { folder } of TOOLS) {
    assert.ok(existsSync(join(REPO_ROOT, "tests", "tools", folder, "package.json")));
    assert.equal(readJson(`tests/tools/${folder}/package.json`).scripts, undefined);
  }
});
