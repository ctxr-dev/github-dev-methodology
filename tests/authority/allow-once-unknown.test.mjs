import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { EXIT } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";

const ENTRY = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "plugins", "calmer", "skills", "calmer", "scripts", "calmer.mjs");
const HOME = mkdtempSync(join(tmpdir(), "calmer-allow-once-"));
const ADVISORY = /advisory \(not hook-enforced\)/;

after(() => rmSync(HOME, { recursive: true, force: true }));

const run = (...args) => spawnSync(process.execPath, [ENTRY, ...args], { encoding: "utf8", timeout: 120_000, env: { PATH: process.env.PATH, HOME, CALMER_HOME: join(HOME, ".calmer") } });
const textOf = (result) => `${result.stdout}${result.stderr}`;

test("AC-6: calmer authority allow-once is an unknown command with the usage exit and no output on stdout", () => {
  const result = run("authority", "allow-once");
  assert.equal(result.status, EXIT.usage);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /unknown command "authority allow-once"/);
});

test("AC-6: status and doctor never call a lock advisory", () => {
  for (const args of [["status"], ["status", "--json"], ["doctor"], ["doctor", "--all"], ["doctor", "--json"]]) {
    const result = run(...args);
    assert.notEqual(result.status, null, args.join(" "));
    assert.doesNotMatch(textOf(result), ADVISORY, args.join(" "));
  }
});
