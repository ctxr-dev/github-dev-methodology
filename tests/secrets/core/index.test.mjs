import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import * as index from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/index.mjs";
import { DEFAULT_BUDGET_MS } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/engine.mjs";
import { ROOT, githubToken } from "./maskers.mjs";

const SECRETS_DIR = join(ROOT, "plugins", "calmer", "skills", "calmer", "scripts", "core", "secrets");
const INDEX = join(SECRETS_DIR, "index.mjs");

test("the module offers exactly mask, scan and assertSendable", () => {
  assert.deepEqual(Object.keys(index).sort(), ["assertSendable", "mask", "scan"]);
  for (const name of Object.keys(index)) assert.equal(typeof index[name], "function", name);
});

test("core/secrets holds the six core files and otherwise only files that secrets-controls owns", () => {
  const core = ["allow-read.mjs", "engine.mjs", "exact.mjs", "index.mjs", "mask.mjs", "rules-core.mjs"];
  const owned = JSON.parse(readFileSync(new URL("../../../openspec/ownership/secrets-controls.json", import.meta.url), "utf8")).prefixes;
  const files = readdirSync(SECRETS_DIR).sort();
  for (const name of core) assert.ok(files.includes(name), name);
  for (const name of files.filter((file) => !core.includes(file))) {
    assert.ok(owned.includes(`plugins/calmer/skills/calmer/scripts/core/secrets/${name}`), `${name} is neither a core file nor owned by secrets-controls`);
  }
});

test("the default masker masks with the shipped v0 rules and denies sends while the dataset is below the floor", async () => {
  assert.equal(await index.mask(`x ${githubToken()} y`), "x ghp_****...(40) y");
  const result = await index.scan(`x ${githubToken()}`, { profile: "block" });
  assert.equal(result.mode, "limited");
  assert.ok(result.hits.some((hit) => hit.rule === "github/pat-classic"));
  assert.match(result.warnings.join("\n"), /fewer than 1000 rules/);
  await assert.rejects(index.assertSendable("clean text"), { code: "cannot-check" });
});

test("a process that masks through the default masker ends by itself", () => {
  const script = `import { mask } from ${JSON.stringify(`file://${INDEX}`)}; process.stdout.write(await mask("k ${githubToken()}"));`;
  const written = execFileSync(process.execPath, ["--input-type=module", "-e", script], { timeout: 2 * DEFAULT_BUDGET_MS, encoding: "utf8" });
  assert.equal(written, "k ghp_****...(40)");
});

test("no file of the masker reads a switch, a switch file or a masker environment variable", () => {
  for (const name of readdirSync(SECRETS_DIR)) {
    const source = readFileSync(join(SECRETS_DIR, name), "utf8");
    assert.equal(/switch/i.test(source), false, name);
    assert.equal(/process\.env\.[A-Za-z_]+/.test(source), false, name);
  }
});
