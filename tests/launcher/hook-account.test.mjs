import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { pathToFileURL } from "node:url";
import { SCRIPTS_DIR } from "../seams/lib/tmp.mjs";
import { HANG_GUARD_MS } from "./lib/sandbox.mjs";

const HOOK_PROCESS = join(SCRIPTS_DIR, "clients", "hook-process.mjs");
const lookupPreload = (body) => ['import os from "node:os";', 'import { syncBuiltinESMExports } from "node:module";', `os.userInfo = () => { ${body} };`, "syncBuiltinESMExports();", ""].join("\n");

let root;
let planted;
let elsewhere;
let throwing;
let working;
before(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "hook-account-")));
  planted = join(root, "planted");
  elsewhere = join(root, "elsewhere");
  for (const account of [planted, elsewhere]) {
    mkdirSync(join(account, ".calmer", "state"), { recursive: true });
    writeFileSync(join(account, ".calmer.configured"), `${join(account, ".calmer")}\n`);
  }
  throwing = join(root, "throwing-lookup.mjs");
  writeFileSync(throwing, lookupPreload('throw new Error("no entry in the account database");'));
  working = join(root, "working-lookup.mjs");
  writeFileSync(working, lookupPreload(`return { homedir: ${JSON.stringify(elsewhere)} };`));
});
after(() => rmSync(root, { recursive: true, force: true }));

function runHookProcess(env, preload) {
  const args = ["--import", pathToFileURL(preload).href, HOOK_PROCESS, "--client", "claude", "--event", "pre"];
  const input = JSON.stringify({ tool_name: "Bash", tool_input: { command: "ls" }, cwd: root });
  return spawnSync(process.execPath, args, { input, encoding: "utf8", env: { PATH: process.env.PATH, ...env }, timeout: HANG_GUARD_MS });
}

test("a hook process whose account lookup throws exits with an error, prints no answer and never reads HOME (C86, M156)", () => {
  const result = runHookProcess({ HOME: planted }, throwing);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /no entry in the account database/);
});

test("the same hook process answers and ends its output when the lookup works, so the failure above is the lookup (C86)", () => {
  const result = runHookProcess({ HOME: planted }, working);
  assert.equal(result.status, 0);
  assert.equal(result.stdout, '{"d":"allow"}\nEND\n');
});
