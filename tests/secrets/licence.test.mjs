import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { tmpDir } from "../seams/lib/tmp.mjs";
import { ADMITTED, LicenceError, checkSource } from "../tools/secrets/licence.mjs";
import { runRefresh } from "../tools/secrets/refresh.mjs";

const SHA = "a".repeat(40);

test("only MIT and Apache-2.0 are admitted", () => {
  assert.deepEqual([...ADMITTED], ["MIT", "Apache-2.0"]);
  assert.equal(checkSource({ name: "gitleaks", spdx: "MIT" }).ok, true);
  assert.equal(checkSource({ name: "kingfisher", spdx: "Apache-2.0" }).ok, true);
});

test("AGPL, CC-BY-SA, a missing licence and look-alike identifiers are refused", () => {
  for (const spdx of ["AGPL-3.0", "AGPL-3.0-only", "CC-BY-SA-4.0", "GPL-3.0", "MIT OR GPL-3.0", "mit", " MIT", null, undefined, "", "NOASSERTION"]) {
    const verdict = checkSource({ name: "some-tool", spdx });
    assert.equal(verdict.ok, false, String(spdx));
    assert.match(verdict.reason, /only MIT and Apache-2\.0 are admitted/);
  }
});

test("TruffleHog, secrets-patterns-db, the Semgrep rules, GitGuardian and GitHub partner patterns are never bundled", () => {
  for (const name of ["TruffleHog", "secrets-patterns-db", "semgrep", "semgrep-rules", "GitGuardian", "github-partner-patterns"]) {
    const verdict = checkSource({ name, spdx: "MIT" });
    assert.equal(verdict.ok, false, name);
    assert.match(verdict.reason, /never bundled/);
  }
});

test("a declared licence that differs from the repository's is refused", () => {
  const verdict = checkSource({ name: "gitleaks", spdx: "Apache-2.0", declared: "MIT" });
  assert.equal(verdict.ok, false);
  assert.match(verdict.reason, /declares MIT but its repository holds Apache-2\.0/);
});

test("an AGPL source makes the whole refresh refuse and nothing is written", async (t) => {
  const outDir = tmpDir(t, "refresh-out-");
  const fetchSource = async () => ({ spdx: "AGPL-3.0", files: [{ path: "rules.json", text: "[]" }], licence: "AGPL text", notice: null });
  await assert.rejects(
    () => runRefresh({ outDir, sources: [{ name: "other-tool", spdx: "AGPL-3.0", ref: SHA, files: ["rules.json"] }], fetchSource, required: [] }),
    (error) => error instanceof LicenceError && /AGPL-3\.0/.test(error.message),
  );
  assert.deepEqual(readdirSync(outDir), []);
});

test("a source that claims MIT while its repository says AGPL is refused", async (t) => {
  const outDir = tmpDir(t, "refresh-out-");
  const fetchSource = async () => ({ spdx: "AGPL-3.0", files: [], licence: "x", notice: null });
  await assert.rejects(() => runRefresh({ outDir, sources: [{ name: "claims-mit", spdx: "MIT", ref: SHA, files: [] }], fetchSource, required: [] }), LicenceError);
  assert.equal(existsSync(`${outDir}/manifest.json`), false);
});
