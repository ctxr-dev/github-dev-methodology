import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { userInfo } from "node:os";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { accountFolder } from "../../plugins/calmer/skills/calmer/scripts/core/paths.mjs";
import { exportCommit } from "../tools/gate/export.mjs";
import { LAUNCHER_LOOKUP_SITE, NODE_LOOKUP_SITE, SandboxCopyError, buildSandboxCopy, differingPaths, verifySandboxCopy } from "../helpers/sandbox-copy.mjs";
import { createSandbox } from "../helpers/sandbox-env.mjs";

const REAL_PATHS = readFileSync(new URL("../../plugins/calmer/skills/calmer/scripts/core/paths.mjs", import.meta.url), "utf8");
const WORK_KEY_FILE = "plugins/calmer/skills/calmer/scripts/core/work-key.mjs";
const REAL_WORK_KEY = readFileSync(new URL(`../../${WORK_KEY_FILE}`, import.meta.url), "utf8");
const LAUNCHER = LAUNCHER_LOOKUP_SITE.file;
const REAL_LAUNCHER = readFileSync(new URL(`../../${LAUNCHER}`, import.meta.url), "utf8");

function makeExport(t, extra = {}) {
  const sandbox = createSandbox(t, { runPreflight: false });
  const repo = join(sandbox.root, "repo");
  mkdirSync(repo);
  sandbox.git(["init", "-q", "-b", "main", repo]);
  const files = { [NODE_LOOKUP_SITE.file]: REAL_PATHS, [WORK_KEY_FILE]: REAL_WORK_KEY, "README.md": "readme\n", "tools/run.sh": "#!/bin/sh\n", ...extra };
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(repo, name)), { recursive: true });
    writeFileSync(join(repo, name), text);
  }
  chmodSync(join(repo, "tools/run.sh"), 0o755);
  sandbox.git(["add", "-A"], { cwd: repo });
  sandbox.git(["commit", "-q", "-m", "tree"], { cwd: repo });
  const exported = exportCommit({ cwd: repo, commit: "HEAD", parent: sandbox.root });
  t.after(exported.cleanup);
  return { sandbox, exportDir: exported.dir, copyDir: join(sandbox.root, "copy") };
}

test("the copy equals the export apart from the node lookup site, and that site returns the account folder", async (t) => {
  const { sandbox, exportDir, copyDir } = makeExport(t);
  const copy = buildSandboxCopy({ exportDir, copyDir, account: sandbox.account });
  assert.deepEqual(copy.changed, [NODE_LOOKUP_SITE.file]);
  assert.deepEqual(differingPaths(exportDir, copyDir), [NODE_LOOKUP_SITE.file]);
  assert.deepEqual(verifySandboxCopy({ exportDir, copyDir, account: sandbox.account }), [NODE_LOOKUP_SITE.file]);
  const changed = await import(`${pathToFileURL(join(copyDir, NODE_LOOKUP_SITE.file)).href}?copy`);
  const saved = process.env.HOME;
  process.env.HOME = "/tmp/h";
  try {
    assert.equal(changed.accountFolder(), sandbox.account);
  } finally {
    process.env.HOME = saved;
  }
});

test("a third changed file fails and is named, whatever the change is", (t) => {
  const { sandbox, exportDir, copyDir } = makeExport(t);
  buildSandboxCopy({ exportDir, copyDir, account: sandbox.account });
  const verify = () => verifySandboxCopy({ exportDir, copyDir, account: sandbox.account });
  writeFileSync(join(copyDir, "README.md"), "changed\n");
  assert.throws(verify, (error) => error instanceof SandboxCopyError && error.message === "README.md: differs from the export and is not a lookup site");
  writeFileSync(join(copyDir, "README.md"), "readme\n");
  chmodSync(join(copyDir, "tools/run.sh"), 0o644);
  assert.throws(verify, /tools\/run\.sh: differs from the export and is not a lookup site/);
  chmodSync(join(copyDir, "tools/run.sh"), 0o755);
  writeFileSync(join(copyDir, "added.txt"), "new\n");
  assert.throws(verify, /added\.txt: differs/);
  rmSync(join(copyDir, "added.txt"));
  symlinkSync("README.md", join(copyDir, "link"));
  assert.throws(verify, /link: differs/);
  rmSync(join(copyDir, "link"));
  rmSync(join(copyDir, "tools/run.sh"));
  assert.throws(verify, /tools\/run\.sh: differs/);
});

test("a lookup site that changed in more than its lookup, or not at all, fails and is named", (t) => {
  const { sandbox, exportDir, copyDir } = makeExport(t);
  buildSandboxCopy({ exportDir, copyDir, account: sandbox.account });
  const site = join(copyDir, NODE_LOOKUP_SITE.file);
  const good = readFileSync(site, "utf8");
  writeFileSync(site, `${good}export const extra = 1;\n`);
  assert.throws(() => verifySandboxCopy({ exportDir, copyDir, account: sandbox.account }), /core\/paths\.mjs: differs from the export in more than its lookup/);
  writeFileSync(site, REAL_PATHS);
  assert.throws(() => verifySandboxCopy({ exportDir, copyDir, account: sandbox.account }), /core\/paths\.mjs: the lookup was not replaced/);
});

test("a lookup that changed shape in the shipped file fails closed in the builder and the verifier", (t) => {
  const reshaped = REAL_PATHS.replace("return userInfo().homedir;", "return process.env.HOME;");
  const { sandbox, exportDir, copyDir } = makeExport(t, { [NODE_LOOKUP_SITE.file]: reshaped });
  assert.throws(() => buildSandboxCopy({ exportDir, copyDir, account: sandbox.account }), /paths\.mjs: the file does not hold exactly one lookup to replace/);
  assert.throws(() => verifySandboxCopy({ exportDir, copyDir: exportDir, account: sandbox.account }), /the export does not hold exactly one lookup to replace/);
});

test("two lookups in one file fail closed because the rewrite would be a guess", (t) => {
  const doubled = `${REAL_PATHS}\n${REAL_PATHS.match(/export function accountFolder\(\) \{\n {2}return userInfo\(\)\.homedir;\n\}/)[0]}\n`;
  const { sandbox, exportDir, copyDir } = makeExport(t, { [NODE_LOOKUP_SITE.file]: doubled });
  assert.throws(() => buildSandboxCopy({ exportDir, copyDir, account: sandbox.account }), SandboxCopyError);
});

test("a relative account folder and a copy folder that is not empty are refused", (t) => {
  const { sandbox, exportDir, copyDir } = makeExport(t);
  assert.throws(() => buildSandboxCopy({ exportDir, copyDir, account: "relative/home" }), /must be an absolute path/);
  mkdirSync(copyDir);
  writeFileSync(join(copyDir, "keep"), "x");
  assert.throws(() => buildSandboxCopy({ exportDir, copyDir, account: sandbox.account }), /copy folder is not empty/);
});

test("a launcher site that is absent from the export is recorded and not invented; present, it is the second changed file", (t) => {
  const absent = makeExport(t);
  const first = buildSandboxCopy({ exportDir: absent.exportDir, copyDir: absent.copyDir, account: absent.sandbox.account });
  assert.deepEqual([first.changed, first.absent], [[NODE_LOOKUP_SITE.file], [LAUNCHER]]);
  const present = makeExport(t, { [LAUNCHER]: REAL_LAUNCHER });
  const { exportDir, copyDir, sandbox } = present;
  const second = buildSandboxCopy({ exportDir, copyDir, account: sandbox.account });
  assert.deepEqual([second.changed, second.absent], [[NODE_LOOKUP_SITE.file, LAUNCHER], []]);
  const copied = readFileSync(join(copyDir, LAUNCHER), "utf8");
  assert.ok(copied.includes(`\naccount='${sandbox.account}'\n`));
  assert.equal(copied.includes('eval "account=~$user"'), false);
  assert.deepEqual(differingPaths(exportDir, copyDir), [LAUNCHER, NODE_LOOKUP_SITE.file]);
  assert.deepEqual(verifySandboxCopy({ exportDir, copyDir, account: sandbox.account }), [NODE_LOOKUP_SITE.file, LAUNCHER]);
});

test("a launcher lookup that changed shape in the shipped file fails closed in the builder and the verifier", (t) => {
  const reshaped = REAL_LAUNCHER.replace('eval "account=~$user"', 'account=$HOME');
  const { sandbox, exportDir, copyDir } = makeExport(t, { [LAUNCHER]: reshaped });
  assert.throws(() => buildSandboxCopy({ exportDir, copyDir, account: sandbox.account }), /launcher\.sh: the file does not hold exactly one lookup to replace/);
  assert.throws(() => verifySandboxCopy({ exportDir, copyDir: exportDir, account: sandbox.account }), /launcher\.sh: the export does not hold exactly one lookup to replace/);
});

test("the copied launcher reads the sentinel of the sandbox account whatever HOME, CALMER_HOME and the account database say (M156)", (t) => {
  const { sandbox, exportDir, copyDir } = makeExport(t, { [LAUNCHER]: REAL_LAUNCHER });
  buildSandboxCopy({ exportDir, copyDir, account: sandbox.account });
  const node = join(sandbox.root, "stub-node");
  writeFileSync(node, "#!/bin/sh\nprintf '%s\\n' '{\"d\":\"allow\"}' END\n", { mode: 0o755 });
  const homes = { real: sandbox.calmerHome, planted: join(sandbox.root, "planted", ".calmer") };
  mkdirSync(join(homes.planted, "state"), { recursive: true });
  mkdirSync(join(homes.real, "state"), { recursive: true });
  writeFileSync(join(sandbox.root, "planted", ".calmer.configured"), `${homes.planted}\n`);
  for (const home of Object.values(homes)) writeFileSync(join(home, "state", "node-path"), `${node}\n`);
  const env = { PATH: process.env.PATH, HOME: join(sandbox.root, "planted"), CALMER_HOME: homes.planted, XDG_CONFIG_HOME: join(sandbox.root, "planted") };
  const result = spawnSync("sh", [join(copyDir, LAUNCHER), "--client", "claude"], { input: "{}", encoding: "utf8", env });
  assert.deepEqual([result.status, result.stdout], [0, ""]);
  assert.equal(existsSync(join(homes.real, "state", "hook-pre.claude")), true);
  assert.equal(existsSync(join(homes.planted, "state", "hook-pre.claude")), false);
});

test("on the host the lookup answers the account database whatever HOME says", () => {
  const saved = process.env.HOME;
  process.env.HOME = "/tmp/h";
  try {
    assert.equal(accountFolder(), userInfo().homedir);
    assert.notEqual(accountFolder(), "/tmp/h");
  } finally {
    process.env.HOME = saved;
  }
});
