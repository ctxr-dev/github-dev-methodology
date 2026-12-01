import assert from "node:assert/strict";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { doctorChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/authority-core.mjs";
import { writeGitConfigRecord } from "../../plugins/calmer/skills/calmer/scripts/core/authority/git-config-record.mjs";
import { createFsAtomic, loadSinks } from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { seededMasker } from "../seams/lib/masker.mjs";
import { SKILL_DIR } from "../seams/lib/tmp.mjs";

const made = [];
const tmp = () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "calmer-authority-doctor-")));
  made.push(dir);
  return dir;
};
after(() => made.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const atomic = createFsAtomic({ sinks: loadSinks(join(SKILL_DIR, "assets/sinks")), masker: seededMasker() });
const gitReporting = (files) => (args) => (args.join(" ") === "var GIT_CONFIG_GLOBAL" ? { status: 0, stdout: `${files.join("\n")}\n` } : { status: 1, stdout: "" });
const execOf = (files, refuse = false) => ({
  binary: () => {
    if (refuse) throw Object.assign(new Error("not recorded"), { name: "ExecRefused" });
    return "/usr/bin/git";
  },
  run: (_tool, args) => gitReporting(files)(args),
});
const portsOf = (home, exec) => ({ home, atomic, exec, cwd: "/repo", account: "/h", exists: () => false, assetsDir: join(SKILL_DIR, "assets") });

test("doctorChecks prints nothing when the machine has no home", () => {
  assert.deepEqual(doctorChecks({ ...portsOf(null, execOf([])) }), []);
});

test("doctorChecks warns, and does not compare, while git is not recorded", () => {
  const lines = doctorChecks(portsOf(tmp(), execOf([], true)));
  assert.deepEqual(lines, [{ id: "authority", level: "warn", message: "git config files: not compared, because Calmer has not recorded git yet; run calmer doctor in your own terminal once" }]);
});

test("doctorChecks gives one authority line whose message joins the parts and whose details list them", async () => {
  const home = tmp();
  const missing = doctorChecks(portsOf(home, execOf(["/h/.gitconfig"])));
  assert.equal(missing.length, 1);
  assert.equal(missing[0].id, "authority");
  assert.equal(missing[0].level, "fail");
  assert.equal(missing[0].message, missing[0].details.join("; "));
  assert.match(missing[0].details[0], /^guard data: 7 files and \d+ rows agree with their cases$/);
  assert.equal(missing[0].details[1], "git config files: the record is missing, so the config files of git are not protected");
  await writeGitConfigRecord({ atomic, home, git: gitReporting(["/h/.gitconfig"]), cwd: "/repo", account: "/h", exists: () => false });
  const same = doctorChecks(portsOf(home, execOf(["/h/.gitconfig"])));
  assert.equal(same[0].level, "ok");
  assert.equal(same[0].details[1], "git config files: the record names 1 files and git reports the same");
});

test("doctorChecks reads the guard data from the guard folder of the assets unless a data folder is given", () => {
  const home = tmp();
  const base = portsOf(home, execOf(["/h/.gitconfig"]));
  const given = doctorChecks({ ...base, dataDir: join(tmp(), "none") });
  assert.match(given[0].details[0], /remote-refs.json cannot be read/);
  assert.equal(given[0].level, "fail");
  assert.notEqual(doctorChecks(base)[0].details[0], given[0].details[0]);
});
