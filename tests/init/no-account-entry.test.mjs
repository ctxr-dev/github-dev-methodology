import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { gitConfigRecordPath } from "../../plugins/calmer/skills/calmer/scripts/core/authority/git-config-record.mjs";
import { runInit } from "../../plugins/calmer/skills/calmer/scripts/core/init/run.mjs";
import { EXIT, installMasker, resetMasker } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { seededMasker } from "../seams/lib/masker.mjs";
import { CALMER, GIT_ENV, SAFE_PATH, composeWorld } from "../seams/lib/compose-world.mjs";

const INSTALL_LINE = "Calmer cannot find the home folder of this account, because the account database has no entry for it. Run Calmer as a named user that has a home folder.";
const RAW_ERROR = /unexpected error|SystemError|uv_os_get_passwd|\n\s+at /;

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

function initWithoutEntry(t, args = []) {
  const world = composeWorld(t, { configured: false });
  const preload = join(world.base, "no-entry.preload.mjs");
  writeFileSync(preload, NO_ENTRY_PRELOAD);
  const env = { PATH: SAFE_PATH, ...GIT_ENV, ...world.fake.env };
  const run = spawnSync(process.execPath, ["--import", pathToFileURL(preload).href, CALMER, "init", ...args], { cwd: world.repo, env, encoding: "utf8", timeout: 60000 });
  return { world, exit: run.status, text: `${run.stdout}${run.stderr}` };
}

async function initOnScratchAccount(t, { isTerminal }) {
  installMasker(seededMasker());
  t.after(resetMasker);
  const world = composeWorld(t);
  assert.equal(existsSync(gitConfigRecordPath(world.home)), false);
  const ctx = { ...(await world.context()), account: world.account, isTerminal, ancestor: null };
  await runInit(["--menu"], ctx);
  return world;
}

test("calmer init for an account with no entry in the account database prints the install line and stops for the user (R7-CI3-5)", (t) => {
  const { exit, text } = initWithoutEntry(t);
  assert.equal(exit, EXIT.needsUser);
  assert.ok(text.includes(INSTALL_LINE), text);
});

test("calmer init for an account with no entry shows no trace and no raw system error (R7-CI3-5)", (t) => {
  const { text } = initWithoutEntry(t);
  assert.doesNotMatch(text, RAW_ERROR);
});

test("calmer init for an account with no entry writes nothing, whatever it is asked (R7-CI3-5)", (t) => {
  for (const args of [[], ["--menu"], ["--decline"]]) {
    const { world, exit } = initWithoutEntry(t, args);
    assert.equal(exit, EXIT.needsUser);
    assert.deepEqual(existsSync(world.home) ? readdirSync(world.home) : [], []);
  }
});

test("calmer init in a terminal writes the git-config-files record (R7-CI3-4)", async (t) => {
  const world = await initOnScratchAccount(t, { isTerminal: true });
  assert.equal(existsSync(gitConfigRecordPath(world.home)), true);
});

test("calmer init outside a terminal writes no git-config-files record (R7-CI3-4)", async (t) => {
  const world = await initOnScratchAccount(t, { isTerminal: false });
  assert.equal(existsSync(gitConfigRecordPath(world.home)), false);
});
