import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { denyProofLines } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/deny-proof.mjs";
import { differences, hashFiles, integrityLines } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/integrity.mjs";
import { tmpDir } from "../seams/lib/tmp.mjs";
import { claude, doctorWorld, levels } from "./lib/world.mjs";

const sha = (text) => createHash("sha256").update(text).digest("hex");

function installedPlugin(t) {
  const root = join(tmpDir(t, "doctor-installed-"), "calmer");
  mkdirSync(join(root, "skills", "calmer"), { recursive: true });
  writeFileSync(join(root, "package.json"), "{}\n");
  writeFileSync(join(root, "skills", "calmer", "SKILL.md"), "skill\n");
  writeFileSync(join(root, "hook.mjs"), "export {};\n");
  const files = { "package.json": sha("{}\n"), "skills/calmer/SKILL.md": sha("skill\n"), "hook.mjs": sha("export {};\n") };
  writeFileSync(join(root, "integrity.json"), JSON.stringify({ v: 2, files }));
  return root;
}
const check = (t, root) => integrityLines(doctorWorld(t, { ports: { pluginRoot: root } }).ports);

test("an installed plugin whose files match the list reads one ok line with the count", (t) => {
  const [line] = check(t, installedPlugin(t));
  assert.equal(line.level, "ok");
  assert.equal(line.message, "Plugin files: all 3 match this release (a tripwire, not protection).");
});

test("a changed file is red and names its path", (t) => {
  const root = installedPlugin(t);
  writeFileSync(join(root, "hook.mjs"), "export const planted = 1;\n");
  const [line] = check(t, root);
  assert.equal(line.level, "fail");
  assert.equal(line.message, "Plugin file changed or missing: hook.mjs. Install the plugin again. This check cannot tell who changed it.");
});

test("a missing file, an added file, a symlink and a missing list are all red", (t) => {
  const missing = installedPlugin(t);
  rmSync(join(missing, "hook.mjs"));
  assert.match(check(t, missing)[0].message, /changed or missing: hook\.mjs\./);
  const added = installedPlugin(t);
  writeFileSync(join(added, "extra.mjs"), "x\n");
  assert.match(check(t, added)[0].message, /changed or missing: extra\.mjs\./);
  const linked = installedPlugin(t);
  rmSync(join(linked, "hook.mjs"));
  symlinkSync("/etc/hosts", join(linked, "hook.mjs"));
  assert.equal(check(t, linked)[0].level, "fail");
  const noList = installedPlugin(t);
  rmSync(join(noList, "integrity.json"));
  assert.match(check(t, noList)[0].message, /changed or missing: integrity\.json\./);
  const oldList = installedPlugin(t);
  writeFileSync(join(oldList, "integrity.json"), JSON.stringify({ v: 1, files: {} }));
  assert.equal(check(t, oldList)[0].level, "fail");
});

test("the integrity list itself is not hashed, and the differences are sorted", (t) => {
  const root = installedPlugin(t);
  assert.deepEqual(Object.keys(hashFiles(root)).sort(), ["hook.mjs", "package.json", "skills/calmer/SKILL.md"]);
  assert.deepEqual(differences({ b: "1", a: "1" }, { a: "2", c: "1" }), ["a", "b", "c"]);
});

test("a development checkout is not checked and never red", (t) => {
  const { ports } = doctorWorld(t);
  const [line] = integrityLines(ports);
  assert.equal(line.level, "ok");
  assert.equal(line.message, "Plugin files: not checked (development checkout)");
  assert.equal(JSON.parse(readFileSync(join(ports.pluginRoot, "..", "..", "package.json"), "utf8")).name, "@ctxr/calmer");
});

const proof = (world, kind, version) => world.ports.atomic.writeKind(kind, join(world.home, "state", `${kind}.claude`), { v: 2, version, call: "c1" });
const inClaude = (t, version) => doctorWorld(t, { ancestor: "claude", env: { CLAUDE_CODE_EXECPATH: `/opt/claude/${version}` } });

test("a client version with no proof is yellow with the probe advice", (t) => {
  const world = inClaude(t, "2.1.145");
  const [line] = denyProofLines(world.ports);
  assert.equal(line.level, "warn");
  assert.equal(line.message, "no proof that claude 2.1.145 obeys a deny: ask the agent to run `calmer probe` once; it must be denied");
});

test("a proof for this version is green, and a proof for an older version is yellow again", async (t) => {
  const world = inClaude(t, "2.1.145");
  await proof(world, "deny-proved", "2.1.145");
  assert.deepEqual(denyProofLines(world.ports).map((line) => [line.level, line.message]), [["ok", "the denied probe ran on claude 2.1.145"]]);
  const newer = inClaude(t, "2.1.150");
  await proof(newer, "deny-proved", "2.1.145");
  assert.deepEqual(levels(denyProofLines(newer.ports)), ["warn"]);
});

test("a deny-ignored stamp is red for as long as it exists, whatever the client", async (t) => {
  const world = doctorWorld(t);
  await proof(world, "deny-ignored", "2.1.145");
  const [line] = denyProofLines(world.ports);
  assert.equal(line.level, "fail");
  assert.equal(line.message, "the client ran the denied probe: hooks are not obeyed on claude 2.1.145");
  world.ports.atomic.removeKind("deny-ignored", join(world.home, "state", "deny-ignored.claude"));
  assert.deepEqual(levels(denyProofLines(world.ports)), ["ok"]);
  assert.ok(claude.id === "claude");
});

test("a plain terminal reads not checked for the deny proof, and an unconfigured machine says nothing", (t) => {
  assert.match(denyProofLines(doctorWorld(t).ports)[0].message, /not checked from a plain terminal/);
  assert.deepEqual(denyProofLines(doctorWorld(t, { configured: false }).ports), []);
});

function packageLayout(t, { git }) {
  const pkg = tmpDir(t, "doctor-package-");
  writeFileSync(join(pkg, "package.json"), JSON.stringify({ name: "@ctxr/calmer" }));
  if (git === "folder") mkdirSync(join(pkg, ".git"));
  if (git === "file") writeFileSync(join(pkg, ".git"), "gitdir: /elsewhere\n");
  const root = join(pkg, "plugins", "calmer");
  mkdirSync(root, { recursive: true });
  writeFileSync(join(root, "hook.mjs"), "export {};\n");
  writeFileSync(join(root, "integrity.json"), JSON.stringify({ v: 2, files: { "hook.mjs": sha("export {};\n") } }));
  writeFileSync(join(root, "hook.mjs"), "export const planted = 1;\n");
  return root;
}

test("an npm install of the package is checked and red when a plugin file changed", (t) => {
  const [line] = check(t, packageLayout(t, { git: "none" }));
  assert.equal(line.level, "fail");
  assert.match(line.message, /changed or missing: hook\.mjs\./);
});

test("a checkout with a .git folder or a .git file beside package.json is not checked", (t) => {
  for (const git of ["folder", "file"]) {
    const [line] = check(t, packageLayout(t, { git }));
    assert.equal(line.message, "Plugin files: not checked (development checkout)");
  }
});
