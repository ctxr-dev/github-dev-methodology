import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { bufferIo } from "../tools/gate/cli.mjs";
import { EXIT, main } from "../tools/release/integrity.mjs";
import { makeRepo } from "./lib/repo.mjs";
import { tmpDir, writeFiles } from "./lib/tmp.mjs";

const sha256 = (text) => createHash("sha256").update(text).digest("hex");
const LIST = "plugins/calmer/integrity.json";

const PLUGIN = {
  "plugins/calmer/package.json": "{}\n",
  "plugins/calmer/.claude-plugin/plugin.json": '{"name":"calmer"}\n',
  "plugins/calmer/skills/calmer/SKILL.md": "# calmer\n",
  "plugins/calmer/skills/calmer/scripts/calmer.mjs": "export {};\n",
};

async function runTool(cwd, argv, deps) {
  const io = bufferIo({ cwd, env: { ...process.env } });
  const code = await main(argv, io, deps);
  return { code, out: io.stdout(), err: io.stderr() };
}

const pluginRoot = (t) => writeFiles(tmpDir(t, "plugin-"), PLUGIN);
const readList = (root) => JSON.parse(readFileSync(join(root, LIST), "utf8"));

test("--integrity --write lists the sha256 of every other file of the plugin folder, sorted, in version 2", async (t) => {
  const root = pluginRoot(t);
  const result = await runTool(root, ["--integrity", "--write"]);
  assert.deepEqual(result, { code: EXIT.ok, out: `wrote ${LIST}\n`, err: "" });
  const written = readList(root);
  assert.equal(written.v, 2);
  assert.deepEqual(written.files, {
    ".claude-plugin/plugin.json": sha256('{"name":"calmer"}\n'),
    "package.json": sha256("{}\n"),
    "skills/calmer/SKILL.md": sha256("# calmer\n"),
    "skills/calmer/scripts/calmer.mjs": sha256("export {};\n"),
  });
  assert.deepEqual(Object.keys(written.files), Object.keys(written.files).sort());
  assert.ok(readFileSync(join(root, LIST), "utf8").endsWith("}\n"));
});

test("writing the list twice gives the same bytes: the list never lists itself", async (t) => {
  const root = pluginRoot(t);
  await runTool(root, ["--integrity", "--write"]);
  const first = readFileSync(join(root, LIST), "utf8");
  await runTool(root, ["--integrity", "--write"]);
  assert.equal(readFileSync(join(root, LIST), "utf8"), first);
  assert.equal(Object.hasOwn(readList(root).files, "integrity.json"), false);
});

test("a list that matches the folder passes", async (t) => {
  const root = pluginRoot(t);
  await runTool(root, ["--integrity", "--write"]);
  assert.deepEqual(await runTool(root, ["--integrity"]), { code: EXIT.ok, out: "ok: plugin integrity list\n", err: "" });
});

test("a file that changed after the list was written fails with the difference", async (t) => {
  const root = pluginRoot(t);
  await runTool(root, ["--integrity", "--write"]);
  writeFileSync(join(root, "plugins/calmer/skills/calmer/SKILL.md"), "# calmer!\n");
  const result = await runTool(root, ["--integrity"]);
  assert.equal(result.code, EXIT.findings);
  assert.equal(result.out, "");
  assert.equal(result.err, `skills/calmer/SKILL.md differs from ${LIST}\n`);
});

test("a file added to the folder and a file removed from it are each named", async (t) => {
  const root = pluginRoot(t);
  await runTool(root, ["--integrity", "--write"]);
  writeFiles(root, { "plugins/calmer/hooks/hooks.json": "{}\n" });
  unlinkSync(join(root, "plugins/calmer/package.json"));
  const result = await runTool(root, ["--integrity"]);
  assert.equal(result.code, EXIT.findings);
  assert.deepEqual(result.err.trim().split("\n"), [
    `hooks/hooks.json is not in ${LIST}`,
    `package.json is in ${LIST} and is not in the plugin folder`,
  ]);
});

test("a list that does not exist is a finding that names the command to write it", async (t) => {
  const result = await runTool(pluginRoot(t), ["--integrity"]);
  assert.equal(result.code, EXIT.findings);
  assert.match(result.err, /plugins\/calmer\/integrity\.json does not exist: write it with node tests\/tools\/release\/integrity\.mjs --integrity --write/);
});

test("a list that is not JSON, not version 2 or not a map of files exits 3", async (t) => {
  for (const content of ["not json", '{"v":1,"files":{}}', '{"v":2}', '{"v":2,"files":null}']) {
    const root = writeFiles(pluginRoot(t), { [LIST]: content });
    const result = await runTool(root, ["--integrity"]);
    assert.equal(result.code, EXIT.unreadable, content);
  }
});

test("a symlink in the plugin folder and a missing plugin folder exit 3", async (t) => {
  const root = pluginRoot(t);
  symlinkSync("package.json", join(root, "plugins/calmer/link.json"));
  const linked = await runTool(root, ["--integrity", "--write"]);
  assert.equal(linked.code, EXIT.unreadable);
  assert.match(linked.err, /link\.json is a symlink/);
  const none = await runTool(tmpDir(t), ["--integrity"]);
  assert.equal(none.code, EXIT.unreadable);
  assert.match(none.err, /plugins\/calmer does not exist/);
});

function stageTarball(t, files, name = "calmer-2.0.0.tgz") {
  const base = tmpDir(t, "tarball-");
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(base, "stage/package", path, ".."), { recursive: true });
    writeFileSync(join(base, "stage/package", path), content);
  }
  const target = join(base, name);
  const made = spawnSync("tar", ["-czf", target, "-C", join(base, "stage"), "package"], { encoding: "utf8" });
  assert.equal(made.status, 0, made.stderr);
  return target;
}

const PACKED = {
  "package.json": '{"name":"@ctxr/calmer","version":"2.0.0"}\n',
  "plugins/calmer/skills/calmer/SKILL.md": "# calmer\n",
  "plugins/calmer/skills/calmer/scripts/calmer.mjs": 'export const a = "a";\n',
};

function recordRepo(t, files, overrides = {}) {
  const entry = { name: "tarball", total: Object.keys(files).length, failed: 0, skipped: 0, files: Object.entries(files).map(([path, content]) => ({ path, sha256: sha256(content) })), ...overrides };
  const record = { v: 1, matrix: [{ name: "macos", total: 4, failed: 0, skipped: 0 }, entry] };
  return makeRepo(t, { "evidence/release.json": `${JSON.stringify(record)}\n`, "src/a.mjs": "export {};\n" });
}

test("C136: the tarball that npm packs again has the file list and the hashes that the matrix recorded", async (t) => {
  const root = recordRepo(t, PACKED);
  const result = await runTool(root, ["--pack", stageTarball(t, PACKED)]);
  assert.deepEqual(result, { code: EXIT.ok, out: "ok: tarball against the record\n", err: "" });
});

test("C136: one changed byte in one file fails the comparison and names only that file", async (t) => {
  const root = recordRepo(t, PACKED);
  const changed = { ...PACKED, "plugins/calmer/skills/calmer/scripts/calmer.mjs": 'export const a = "b";\n' };
  const result = await runTool(root, ["--pack", stageTarball(t, changed)]);
  assert.equal(result.code, EXIT.findings);
  assert.equal(result.out, "");
  assert.equal(result.err, "plugins/calmer/skills/calmer/scripts/calmer.mjs in the tarball differs from the file that the matrix packed\n");
});

test("C136: a file that the matrix did not pack and a file that it packed and the tarball lacks are each named", async (t) => {
  const root = recordRepo(t, PACKED);
  const { "package.json": dropped, ...rest } = PACKED;
  assert.ok(dropped);
  const result = await runTool(root, ["--pack", stageTarball(t, { ...rest, "extra/x.mjs": "export {};\n" })]);
  assert.equal(result.code, EXIT.findings);
  assert.deepEqual(result.err.trim().split("\n"), [
    "the tarball holds extra/x.mjs, which the matrix did not pack",
    "the tarball lacks package.json, which the matrix packed",
  ]);
});

test("C136: a record with no tarball entry, or an entry with no file list, fails", async (t) => {
  const tarball = stageTarball(t, PACKED);
  const none = makeRepo(t, { "evidence/release.json": `${JSON.stringify({ v: 1, matrix: [] })}\n` });
  assert.match((await runTool(none, ["--pack", tarball])).err, /the matrix section of the record has no tarball entry with a list of files/);
  const noList = recordRepo(t, PACKED, { files: "all" });
  assert.equal((await runTool(noList, ["--pack", tarball])).code, EXIT.findings);
});

test("C136: a file that is not a gzip tar, a tarball with no package folder and a tree with no record exit 3", async (t) => {
  const root = recordRepo(t, PACKED);
  const notTar = join(tmpDir(t), "x.tgz");
  writeFileSync(notTar, "plain text");
  const broken = await runTool(root, ["--pack", notTar]);
  assert.equal(broken.code, EXIT.unreadable);
  assert.match(broken.err, /tar -xzf .* failed with exit/);
  const base = tmpDir(t, "other-");
  mkdirSync(join(base, "stage/other"), { recursive: true });
  writeFileSync(join(base, "stage/other/a"), "a");
  spawnSync("tar", ["-czf", join(base, "o.tgz"), "-C", join(base, "stage"), "other"]);
  const wrongRoot = await runTool(root, ["--pack", join(base, "o.tgz")]);
  assert.equal(wrongRoot.code, EXIT.unreadable);
  assert.match(wrongRoot.err, /holds no package folder, so npm did not pack it/);
  const bare = makeRepo(t, { "src/a.mjs": "export {};\n" });
  assert.equal((await runTool(bare, ["--pack", stageTarball(t, PACKED)])).code, EXIT.unreadable);
});

test("C136: a tarball that npm itself packs with --ignore-scripts matches the list that was recorded from it", async (t) => {
  const project = tmpDir(t, "project-");
  const manifest = { name: "@ctxr/fixture", version: "1.0.0", files: ["lib"], scripts: { prepack: "node -e \"require('fs').writeFileSync('prepack-ran','x')\"" } };
  writeFiles(project, { "package.json": `${JSON.stringify(manifest)}\n`, "lib/a.mjs": "export const a = 1;\n", "lib/deep/b.mjs": "export const b = 2;\n" });
  const out = tmpDir(t, "out-");
  const env = { ...process.env, npm_config_update_notifier: "false", npm_config_loglevel: "error" };
  const packed = spawnSync("npm", ["pack", "--ignore-scripts", "--json", "--pack-destination", out], { cwd: project, env, encoding: "utf8" });
  assert.equal(packed.status, 0, packed.stderr);
  assert.equal(existsSync(join(project, "prepack-ran")), false);
  const { filename, files } = JSON.parse(packed.stdout)[0];
  const contents = Object.fromEntries(files.map(({ path }) => [path, readFileSync(join(project, path), "utf8")]));
  const root = recordRepo(t, contents);
  assert.deepEqual(await runTool(root, ["--pack", join(out, filename)]), { code: EXIT.ok, out: "ok: tarball against the record\n", err: "" });
});
