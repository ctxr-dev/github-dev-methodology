import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { gitConfigRecordPath } from "../../plugins/calmer/skills/calmer/scripts/core/authority/git-config-record.mjs";
import { runDoctor } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/run.mjs";
import { installMasker, resetMasker } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { seededMasker } from "../seams/lib/masker.mjs";
import { CALMER, GIT_ENV, SAFE_PATH, composeWorld } from "../seams/lib/compose-world.mjs";

const INSTALL_LINE = "Calmer cannot find the home folder of this account, because the account database has no entry for it. Run Calmer as a named user that has a home folder.";
const RAW_ERROR = /could not run|uv_os_get_passwd|SystemError|must be of type string|TypeError/;
const ACCOUNT_BOUND = ["change-host", "init-harness", "work-items"];

const NO_ENTRY_PRELOAD = [
  'import { syncBuiltinESMExports } from "node:module";',
  'import os from "node:os";',
  "",
  "os.userInfo = () => {",
  '  throw Object.assign(new Error("A system error occurred: uv_os_get_passwd returned ENOENT (no such file or directory)"), { name: "SystemError", code: "ERR_SYSTEM_ERROR" });',
  "};",
  "syncBuiltinESMExports();",
  "",
].join("\n");

function doctorWithoutEntry(t, args = []) {
  const world = composeWorld(t, { configured: false });
  const preload = join(world.base, "no-entry.preload.mjs");
  writeFileSync(preload, NO_ENTRY_PRELOAD);
  const env = { PATH: SAFE_PATH, ...GIT_ENV, ...world.fake.env };
  const run = spawnSync(process.execPath, ["--import", pathToFileURL(preload).href, CALMER, "doctor", "--json", ...args], { cwd: world.repo, env, encoding: "utf8", timeout: 60000 });
  return { exit: run.status, checks: JSON.parse(run.stdout).data.checks, err: run.stderr };
}

async function doctorOnScratchAccount(t, { isTerminal }) {
  installMasker(seededMasker());
  t.after(resetMasker);
  const world = composeWorld(t);
  assert.equal(existsSync(gitConfigRecordPath(world.home)), false);
  const ctx = { ...(await world.context()), account: world.account, isTerminal };
  const result = await runDoctor([], ctx);
  return { world, checks: result.data.checks };
}

test("a doctor run for an account with no entry in the account database is red and gives the install line (R7-CI3-3)", (t) => {
  const { exit, checks } = doctorWithoutEntry(t);
  const row = checks.find((check) => check.id === "records.account");
  assert.equal(exit, 1);
  assert.equal(row?.level, "fail");
  assert.equal(row?.message, INSTALL_LINE);
});

test("a doctor run for an account with no entry shows no raw error text on any row (R7-CI3-3)", (t) => {
  const { checks, err } = doctorWithoutEntry(t);
  for (const check of checks) assert.doesNotMatch(check.message, RAW_ERROR, `${check.id}: ${check.message}`);
  assert.doesNotMatch(err, RAW_ERROR);
});

test("a doctor run with --all names the checks that need the account as skipped for that reason (R7-CI3-3)", (t) => {
  const { checks } = doctorWithoutEntry(t, ["--all"]);
  const skipped = checks.filter((check) => check.message.startsWith("Skipped "));
  assert.deepEqual(skipped.map((check) => check.id).sort(), ACCOUNT_BOUND);
  for (const check of skipped) assert.match(check.message, /the account database has no entry for this account/);
});

test("calmer doctor in a terminal writes the git-config-files record, so the authority row is not red for a missing record (R7-CI3-4)", async (t) => {
  const { checks } = await doctorOnScratchAccount(t, { isTerminal: true });
  const authority = checks.find((check) => check.id === "authority");
  assert.match(authority?.message ?? "", /git config files: the record names \d+ files and git reports the same/);
});

test("the record that a terminal doctor writes exists on disk (R7-CI3-4)", async (t) => {
  const { world } = await doctorOnScratchAccount(t, { isTerminal: true });
  assert.equal(existsSync(gitConfigRecordPath(world.home)), true);
});

test("calmer doctor outside a terminal writes no git-config-files record (R7-CI3-4)", async (t) => {
  const { world, checks } = await doctorOnScratchAccount(t, { isTerminal: false });
  assert.equal(existsSync(gitConfigRecordPath(world.home)), false);
  assert.match(checks.find((check) => check.id === "authority")?.message ?? "", /the record is missing/);
});
