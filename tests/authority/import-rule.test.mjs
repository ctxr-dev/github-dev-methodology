import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { listFiles, readSources } from "../repo-rules/lib/files.mjs";
import { REPO_ROOT } from "../seams/lib/tmp.mjs";
import { expanderViolations, isolationViolations, postureViolations } from "./lib/oracle-isolation.mjs";

const PRODUCT_FILE = /^(?:plugins\/|\.claude-plugin\/)/;
const TEXT_FILE = /\.(?:mjs|cjs|js|json|md|sh|toml|yml|yaml|txt)$/;
const AUTHORITY = "plugins/calmer/skills/calmer/scripts/core/authority";

const productFiles = () => listFiles(REPO_ROOT).filter((path) => PRODUCT_FILE.test(path) && TEXT_FILE.test(path) && !path.includes("node_modules/") && statSync(join(REPO_ROOT, path)).isFile());
const mutated = (path, source) => new Map([[path, source]]);

test("no product file imports or names the oracle table or its expander, and the scan reads the whole product tree", () => {
  const files = productFiles();
  assert.ok(files.length > 100, `only ${files.length} product files were scanned`);
  assert.ok(files.some((path) => path.startsWith(`${AUTHORITY}/`)));
  assert.deepEqual(isolationViolations(readSources(REPO_ROOT, files)), []);
});

test("the oracle table and its expander live in tests and nowhere in the product tree", () => {
  for (const name of ["oracle.json", "expand.mjs"]) {
    assert.ok(existsSync(join(REPO_ROOT, "tests/authority", name)), name);
    assert.deepEqual(productFiles().filter((path) => path.endsWith(`/${name}`) || path === name), []);
  }
});

test("the expander imports node modules only, so the expansion cannot follow the code under test", () => {
  assert.deepEqual(expanderViolations(readFileSync(join(REPO_ROOT, "tests/authority/expand.mjs"), "utf8")), []);
});

test("the rule fails for an import of the expander, a file read of the oracle, a split path and a name in a data file", () => {
  const product = "plugins/calmer/skills/calmer/scripts/core/authority/decide.mjs";
  const imported = isolationViolations(mutated(product, 'import { expandAuthority } from "../../../../../../../tests/authority/expand.mjs";\n'));
  assert.deepEqual(imported, [`${product} imports ../../../../../../../tests/authority/expand.mjs, which leaves the product tree for tests`, `${product} names the oracle or its expander`]);
  const helper = isolationViolations(mutated(product, 'import { tmp } from "../../../../../../../tests/seams/lib/tmp.mjs";\n'));
  assert.deepEqual(helper, [`${product} imports ../../../../../../../tests/seams/lib/tmp.mjs, which leaves the product tree for tests`]);
  const read = isolationViolations(mutated(product, 'const table = JSON.parse(readFileSync(new URL("../../../../../../tests/authority/oracle.json", import.meta.url), "utf8"));\n'));
  assert.deepEqual(read, [`${product} names the oracle or its expander`]);
  const split = isolationViolations(mutated(product, 'const table = join(root, "tests", "authority", "table.json");\n'));
  assert.deepEqual(split, [`${product} names the oracle or its expander`]);
  const data = isolationViolations(mutated("plugins/calmer/skills/calmer/assets/guard/x.json", '{"source": "tests/authority/oracle.json"}\n'));
  assert.deepEqual(data, ["plugins/calmer/skills/calmer/assets/guard/x.json names the oracle or its expander"]);
});

test("the rule does not fail for an ordinary import inside the product tree", () => {
  const product = "plugins/calmer/skills/calmer/scripts/core/authority/decide.mjs";
  assert.deepEqual(isolationViolations(mutated(product, 'import { rows } from "./rows-ask.mjs";\nimport { join } from "node:path";\nconst data = await import("./guard-store.mjs");\n')), []);
});

test("the expander rule fails for an import of product code", () => {
  const found = expanderViolations('import { readFileSync } from "node:fs";\nimport { decide } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide.mjs";\n');
  assert.deepEqual(found, ["the expander imports ../../plugins/calmer/skills/calmer/scripts/core/authority/decide.mjs, and it may import only node: modules"]);
  assert.deepEqual(expanderViolations('import { readFileSync } from "node:fs";\n'), []);
});

test("nothing under core/authority imports the module that names the card", () => {
  const files = readSources(REPO_ROOT, productFiles().filter((path) => path.startsWith(`${AUTHORITY}/`)));
  assert.ok(files.size > 30);
  assert.deepEqual(postureViolations(files), []);
});

test("the card rule fails for a static, a re-exported and a dynamic import of the card module and passes an unrelated name", () => {
  const folder = `${AUTHORITY}/decide.mjs`;
  assert.equal(postureViolations(mutated(folder, 'import { postureOf } from "../init/posture.mjs";\n')).length, 1);
  assert.equal(postureViolations(mutated(folder, 'export { postureOf } from "../init/posture.mjs";\n')).length, 1);
  assert.equal(postureViolations(mutated(folder, 'const card = await import("../init/posture.mjs");\n')).length, 1);
  assert.deepEqual(postureViolations(mutated(folder, 'import { x } from "./postures-of-git.mjs";\nimport { y } from "../init/other.mjs";\n')), []);
  assert.deepEqual(postureViolations(mutated("plugins/calmer/skills/calmer/scripts/core/init/menu.mjs", 'import { postureOf } from "./posture.mjs";\n')), []);
});
