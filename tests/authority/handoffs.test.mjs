import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { checks } from "../../plugins/calmer/skills/calmer/scripts/commands/validate-release/authority-core.mjs";
import { authorityCheck } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/authority-core.mjs";
import { compileSchema } from "../../plugins/calmer/skills/calmer/scripts/core/data.mjs";
import { createFsAtomic, loadSinks } from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { RECORD_KIND, gitConfigRecordPath, writeGitConfigRecord } from "../../plugins/calmer/skills/calmer/scripts/core/authority/git-config-record.mjs";
import { seededMasker } from "../seams/lib/masker.mjs";
import { REPO_ROOT, SKILL_DIR } from "../seams/lib/tmp.mjs";

const made = [];
const tmp = () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "calmer-handoff-")));
  made.push(dir);
  return dir;
};
after(() => made.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const SKILL = "plugins/calmer/skills/calmer";
const rows = JSON.parse(readFileSync(join(SKILL_DIR, "assets/registry/permissions.json"), "utf8"));
const rowOf = (id) => rows.find((row) => row.id === id);
const LOCKS = ["permissions.commit", "permissions.push", "permissions.pr", "permissions.merge", "permissions.auto_merge"];
const atomicOf = () => createFsAtomic({ sinks: loadSinks(join(SKILL_DIR, "assets/sinks")), masker: seededMasker() });
const ok = (stdout) => ({ status: 0, stdout });
const gitReporting = (files) => (args) => (args.join(" ") === "var GIT_CONFIG_GLOBAL" ? ok(files.join("\n") + "\n") : { status: 1, stdout: "" });

test("the sink file maps the record of git config files as a machine file of paths", () => {
  const { kinds } = loadSinks(join(SKILL_DIR, "assets/sinks"));
  const kind = kinds.get(RECORD_KIND);
  assert.equal(kind.slice, "authority-core");
  assert.equal(kind.mode, "machine");
  assert.equal(kind.pattern, "state/git-config-files");
  assert.deepEqual(kind.fields, { "files[]": "path" });
  assert.ok(kinds.has("preview"));
});

test("the registry file holds the five lock keys, the thread key and the fence key with no other key", () => {
  assert.deepEqual(rows.map((row) => row.id), [...LOCKS.slice(0, 3), "permissions.merge", "permissions.auto_merge", "permissions.resolve_person_threads", "permissions.write_fence"]);
  for (const row of rows) {
    assert.deepEqual(Object.keys(row), ["id", "type", "layers", "default", "requires", "since", "category", "profile_derived", "per_reviewer", "yield", "copy"], row.id);
    assert.deepEqual(row.layers, ["global", "org", "repo"], row.id);
    assert.equal(row.since, 1);
    assert.equal(row.category, "permissions");
  }
});

test("a lock key takes ask, scoped or never, defaults to ask and refuses always", () => {
  for (const id of LOCKS) {
    const check = compileSchema(rowOf(id).type);
    assert.equal(rowOf(id).default, "ask", id);
    for (const value of ["ask", "scoped", "never"]) assert.deepEqual(check(value), [], id + " " + value);
    for (const value of ["always", "allow", "", 1, null]) assert.ok(check(value).length > 0, id + " " + String(value));
  }
  assert.deepEqual(LOCKS.map((id) => rowOf(id).copy), ["Q5.1", "Q5.2", "Q5.7", "Q5.3", "Q5.4"]);
});

test("the thread key is a flag that defaults to resolving bot threads only", () => {
  const row = rowOf("permissions.resolve_person_threads");
  assert.equal(row.type, "boolean");
  assert.equal(row.default, false);
  assert.equal(row.copy, "Q5.8");
});

test("the fence key is a flag that defaults to on and has no init question yet", () => {
  const row = rowOf("permissions.write_fence");
  assert.equal(row.type, "boolean");
  assert.equal(row.default, true);
  assert.equal(row.copy, null);
});

test("the doctor check is red until the record of git config files exists, then follows what git reports", async () => {
  const home = tmp();
  const atomic = atomicOf();
  const base = { dataDir: join(SKILL_DIR, "assets/guard"), atomic, home, cwd: "/repo", account: "/h", exists: () => false };
  const missing = authorityCheck({ ...base, git: gitReporting(["/h/.gitconfig"]) });
  assert.equal(missing.id, "authority");
  assert.equal(missing.level, "fail");
  assert.match(missing.message, /the record is missing/);
  await writeGitConfigRecord({ atomic, home, git: gitReporting(["/h/.gitconfig"]), cwd: "/repo", account: "/h", exists: () => false });
  const same = authorityCheck({ ...base, git: gitReporting(["/h/.gitconfig"]) });
  assert.equal(same.level, "ok");
  assert.match(same.lines[1], /the record names 1 files and git reports the same/);
  const changed = authorityCheck({ ...base, git: gitReporting(["/h/.gitconfig", "/h/.gitconfig-new"]) });
  assert.equal(changed.level, "fail");
  assert.match(changed.message, /differs from what git reports now \(1 new, 0 gone\)/);
  writeFileSync(gitConfigRecordPath(home), "{broken");
  const broken = authorityCheck({ ...base, git: gitReporting(["/h/.gitconfig"]) });
  assert.equal(broken.level, "fail");
  assert.match(broken.message, /the record cannot be read/);
  assert.equal(broken.message, broken.lines.join("\n"));
});

test("the doctor check is red when a guard data file is broken or missing", async () => {
  const home = tmp();
  const atomic = atomicOf();
  const git = gitReporting(["/h/.gitconfig"]);
  await writeGitConfigRecord({ atomic, home, git, cwd: "/repo", account: "/h", exists: () => false });
  const dataDir = join(tmp(), "guard");
  cpSync(join(SKILL_DIR, "assets/guard"), dataDir, { recursive: true });
  const base = { dataDir, atomic, home, git, cwd: "/repo", account: "/h", exists: () => false };
  assert.equal(authorityCheck(base).level, "ok");
  assert.match(authorityCheck(base).lines[0], /^guard data: 7 files and \d+ rows agree with their cases$/);
  const readers = JSON.parse(readFileSync(join(dataDir, "readers.json"), "utf8"));
  writeFileSync(join(dataDir, "readers.json"), JSON.stringify({ ...readers, readers: [...readers.readers, "a/b"] }));
  const bad = authorityCheck(base);
  assert.equal(bad.level, "fail");
  assert.match(bad.lines[0], /guard data: 1 problems, the first is readers.json: a\/b has a slash/);
  rmSync(join(dataDir, "remote-refs.json"));
  assert.match(authorityCheck(base).lines[0], /remote-refs.json cannot be read/);
});

test("the release checks pass on this repository and are three", () => {
  assert.deepEqual(checks.map((check) => check.name), ["authority-core guard data", "authority-core registry file", "authority-core sink file"]);
  for (const check of checks) assert.deepEqual(check.run(REPO_ROOT), [], check.name);
});

function rootCopy() {
  const root = tmp();
  for (const part of ["assets/guard", "assets/registry", "assets/sinks"]) cpSync(join(SKILL_DIR, part), join(root, SKILL, part), { recursive: true });
  return root;
}
const edit = (root, file, change) => {
  const path = join(root, SKILL, file);
  writeFileSync(path, JSON.stringify(change(JSON.parse(readFileSync(path, "utf8")))));
};
const problems = (name, root) => checks.find((check) => check.name === name).run(root).join("\n");

test("each release check fails when its file is broken", () => {
  const registry = "authority-core registry file";
  let root = rootCopy();
  edit(root, "assets/registry/permissions.json", (list) => list.map((row) => (row.id === "permissions.merge" ? { ...row, default: "scoped" } : row)));
  assert.match(problems(registry, root), /permissions.merge must default to ask/);
  root = rootCopy();
  edit(root, "assets/registry/permissions.json", (list) => list.filter((row) => row.id !== "permissions.push"));
  assert.match(problems(registry, root), /lacks the key permissions.push/);
  root = rootCopy();
  edit(root, "assets/registry/permissions.json", (list) => list.map((row) => (row.id === "permissions.pr" ? { ...row, type: "string" } : row)));
  assert.match(problems(registry, root), /permissions.pr accepts the value always/);
  root = rootCopy();
  edit(root, "assets/registry/permissions.json", (list) => [...list, list[0]]);
  assert.match(problems(registry, root), /lists permissions.commit twice/);
  root = rootCopy();
  edit(root, "assets/registry/permissions.json", (list) => list.map(({ yield: dropped, ...row }) => row));
  assert.match(problems(registry, root), /lacks the field yield/);
  root = rootCopy();
  edit(root, "assets/guard/readers.json", (data) => ({ ...data, readers: [...data.readers, "a/b"] }));
  assert.match(problems("authority-core guard data", root), /a\/b has a slash/);
  root = rootCopy();
  rmSync(join(root, SKILL, "assets/sinks/authority-core.json"));
  assert.match(problems("authority-core sink file", root), /no sink file maps the kind git-config-files/);
  root = rootCopy();
  edit(root, "assets/sinks/authority-core.json", (data) => ({ ...data, kinds: [{ ...data.kinds[0], fields: {} }] }));
  assert.match(problems("authority-core sink file", root), /must be a machine file with files\[\] as paths/);
  assert.match(problems("authority-core registry file", tmp()), /permissions.json cannot be read/);
});
