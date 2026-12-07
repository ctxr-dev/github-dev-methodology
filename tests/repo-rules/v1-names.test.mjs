import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { test } from "node:test";

const REPO_ROOT = resolve(import.meta.dirname, "..", "..");
const ALLOWLIST_PATH = join(import.meta.dirname, "v1-names-allowlist.json");
const PLUGIN_FOLDER = "plugins/calmer";
const SKILL_FOLDER = `${PLUGIN_FOLDER}/skills/calmer`;
const SKIPPED_FOLDERS = new Set([".git", "node_modules"]);
const GIT_ENV_KEYS = ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE"];
const MAX_BUFFER = 64 * 1024 * 1024;
const PATH_SEGMENT = /^[A-Za-z0-9._@-]+$/;

const V1_NAMES = [
  { name: "github-dev-methodology", pattern: /github-dev-methodology/ },
  { name: "gdm", pattern: /(?<![A-Za-z0-9_])gdm(?![A-Za-z0-9_])/ },
  { name: ".github-dev-methodology", pattern: /\.github-dev-methodology/ },
  { name: "gdm:start", pattern: /gdm:start/ },
  { name: "gdm:end", pattern: /gdm:end/ },
];

const MANIFESTS = [".claude-plugin/plugin.json", ".codex-plugin/plugin.json", "package.json"].map((file) => `${PLUGIN_FOLDER}/${file}`);
const SCRIPT_FOLDERS = ["core", "providers/github", "clients/claude", "clients/codex", "clients/omp", "commands"].map((folder) => `${SKILL_FOLDER}/scripts/${folder}`);
const ASSET_FOLDERS = ["registry", "data", "sinks", "profiles", "contracts", "guard", "outcome-copy", "posted", "documents", "contribute", "codex"].map((folder) => `${SKILL_FOLDER}/assets/${folder}`);

function gitEnv() {
  const env = { ...process.env };
  for (const key of GIT_ENV_KEYS) delete env[key];
  return env;
}

function git(root, args) {
  return execFileSync("git", ["-C", root, ...args], { encoding: "utf8", env: gitEnv(), stdio: ["ignore", "pipe", "ignore"], maxBuffer: MAX_BUFFER });
}

function checkoutFiles(root) {
  try {
    if (realpathSync(git(root, ["rev-parse", "--show-toplevel"]).trim()) !== realpathSync(root)) return undefined;
    return git(root, ["ls-files", "-z", "--cached", "--others", "--exclude-standard"]).split("\0").filter(Boolean);
  } catch {
    return undefined;
  }
}

function walkedFiles(root, folder = root) {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const full = join(folder, entry.name);
    if (entry.isDirectory()) return SKIPPED_FOLDERS.has(entry.name) ? [] : walkedFiles(root, full);
    return entry.isFile() ? [relative(root, full).split(sep).join("/")] : [];
  });
}

const filesOf = (root) => checkoutFiles(root) ?? walkedFiles(root);

function textOf(path) {
  try {
    const buffer = readFileSync(path);
    return buffer.includes(0) ? "" : buffer.toString("utf8");
  } catch {
    return "";
  }
}

const namesIn = (text) => V1_NAMES.filter(({ pattern }) => pattern.test(text)).map(({ name }) => name);

function v1NameHits(root) {
  return filesOf(root).flatMap((file) => {
    const names = [...new Set([...namesIn(file), ...namesIn(textOf(join(root, file)))])];
    return names.length === 0 ? [] : [{ file, names }];
  });
}

const covers = (path, file) => file === path || file.startsWith(`${path}/`);

const hitsOutside = (hits, entries) => hits.filter(({ file }) => !entries.some(({ path }) => covers(path, file)));

function assertOnlyAllowlisted(root, entries) {
  const outside = hitsOutside(v1NameHits(root), entries);
  if (outside.length === 0) return;
  throw new Error(`a v1 name is outside the allowlist:\n${outside.map(({ file, names }) => `  ${file}: ${names.join(", ")}`).join("\n")}`);
}

const isPlainPath = (path) => path.split("/").every((segment) => PATH_SEGMENT.test(segment) && segment !== "." && segment !== "..");

function allowlistProblems(entries) {
  if (!Array.isArray(entries)) return ["entries must be an array"];
  const seen = new Set();
  return entries.flatMap((entry, index) => {
    const label = `entries[${index}]`;
    const path = typeof entry?.path === "string" ? entry.path : "";
    const problems = [];
    if (!isPlainPath(path)) problems.push(`${label}: path must be a plain repo-relative file or folder`);
    if (seen.has(path)) problems.push(`${label}: ${path} is listed twice`);
    seen.add(path);
    if (typeof entry?.reason !== "string" || entry.reason.trim() === "") problems.push(`${label}: a reason is required`);
    return problems;
  });
}

const loadAllowlist = () => JSON.parse(readFileSync(ALLOWLIST_PATH, "utf8")).entries;

const readRepoJson = (path) => JSON.parse(readFileSync(join(REPO_ROOT, path), "utf8"));

const foldersWithoutFiles = (files, folders) => folders.filter((folder) => !files.some((file) => file.startsWith(`${folder}/`)));

const entriesOf = (files, folder) => [...new Set(files.filter((file) => file.startsWith(`${folder}/`)).map((file) => file.slice(folder.length + 1).split("/")[0]))].sort();

const isCodexSkillsFile = (file) => /(^|\/)codex\/skills(\/|$)/.test(file);

function makeTree(t, files) {
  const root = mkdtempSync(join(tmpdir(), "v1-names-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

const DATED = [{ path: "docs/decisions", reason: "dated record" }];

test("the search covers the five v1 names of the spec", () => {
  assert.deepEqual(V1_NAMES.map(({ name }) => name), ["github-dev-methodology", "gdm", ".github-dev-methodology", "gdm:start", "gdm:end"]);
});

test("a stray v1 name outside the allowlist fails the search and names the file", (t) => {
  const root = makeTree(t, { "docs/decisions/d.md": "gdm:start\n", "src/stray.mjs": "const a = 'gdm:start';\n", "src/clean.mjs": "export {};\n" });
  assert.throws(() => assertOnlyAllowlisted(root, DATED), (error) => /src\/stray\.mjs: gdm, gdm:start/.test(error.message) && !/clean\.mjs|d\.md/.test(error.message));
});

for (const text of ["github-dev-methodology", "run gdm now", ".github-dev-methodology/config.json", "<!-- gdm:start -->", "<!-- gdm:end -->"]) {
  test(`the text "${text}" is a hit`, (t) => {
    const root = makeTree(t, { "a.md": `${text}\n` });
    assert.deepEqual(v1NameHits(root).map(({ file }) => file), ["a.md"]);
  });
}

for (const text of ["gdmx", "xgdm", "a1gdm9", "gdm_home", "GDM_HOME", "github-dev"]) {
  test(`the text "${text}" is no hit`, (t) => {
    const root = makeTree(t, { "a.md": `${text}\n` });
    assert.deepEqual(v1NameHits(root), []);
  });
}

test("a path that holds a v1 name is a hit even when its text is clean", (t) => {
  const root = makeTree(t, { "plugins/github-dev-methodology/a.md": "clean\n", ".github-dev-methodology/config.json": "{}\n" });
  assert.deepEqual(v1NameHits(root).map(({ file }) => file).sort(), [".github-dev-methodology/config.json", "plugins/github-dev-methodology/a.md"]);
});

test("an allowlisted file passes and an allowlisted folder covers only what is below it", (t) => {
  const root = makeTree(t, { "docs/decisions/a.md": "gdm\n", "docs/decisions-extra/b.md": "gdm\n" });
  assert.deepEqual(hitsOutside(v1NameHits(root), DATED).map(({ file }) => file), ["docs/decisions-extra/b.md"]);
  assert.doesNotThrow(() => assertOnlyAllowlisted(root, [{ path: "docs/decisions/a.md", reason: "r" }, { path: "docs/decisions-extra", reason: "r" }]));
});

test("a .git folder, a node_modules folder and a binary file are not searched", (t) => {
  const root = makeTree(t, { ".git/config": "gdm\n", "node_modules/x/index.js": "gdm\n" });
  writeFileSync(join(root, "image.bin"), Buffer.from([0, 1, 2, ...Buffer.from("gdm:start")]));
  assert.deepEqual(v1NameHits(root), []);
});

test("in a git checkout tracked and untracked files are searched and ignored files are not", (t) => {
  const root = makeTree(t, { "tracked.md": "gdm\n", "untracked.md": "gdm:start\n", "ignored.md": "gdm:end\n", ".gitignore": "ignored.md\n" });
  git(root, ["init", "-q"]);
  git(root, ["add", "tracked.md"]);
  assert.deepEqual(filesOf(root).sort(), [".gitignore", "tracked.md", "untracked.md"]);
  assert.deepEqual(v1NameHits(root).map(({ file }) => file).sort(), ["tracked.md", "untracked.md"]);
});

test("a folder inside another git checkout is walked, not listed by the outer checkout", (t) => {
  const outer = makeTree(t, { "inner/a.md": "gdm\n" });
  git(outer, ["init", "-q"]);
  assert.deepEqual(filesOf(join(outer, "inner")), ["a.md"]);
});

test("the allowlist file is well formed", () => {
  assert.deepEqual(allowlistProblems(loadAllowlist()), []);
});

for (const [name, entries, expected] of [
  ["a missing reason", [{ path: "a.md", reason: " " }], /a reason is required/],
  ["a glob path", [{ path: "docs/*", reason: "r" }], /plain repo-relative/],
  ["an absolute path", [{ path: "/docs", reason: "r" }], /plain repo-relative/],
  ["a parent path", [{ path: "../docs", reason: "r" }], /plain repo-relative/],
  ["a duplicate", [{ path: "a.md", reason: "r" }, { path: "a.md", reason: "r" }], /listed twice/],
]) {
  test(`an allowlist with ${name} is refused`, () => {
    assert.match(allowlistProblems(entries).join("\n"), expected);
  });
}

test("every v1 name of the repository sits in an allowlisted file", () => {
  assertOnlyAllowlisted(REPO_ROOT, loadAllowlist());
});

test("the plugin folder holds the three manifests, each named calmer", () => {
  for (const manifest of MANIFESTS) assert.equal(readRepoJson(manifest).name, "calmer", manifest);
});

test("the Codex manifest names the one skills folder and no codex/skills folder exists", () => {
  assert.equal(readRepoJson(`${PLUGIN_FOLDER}/.codex-plugin/plugin.json`).skills, "./skills/");
  assert.deepEqual(filesOf(REPO_ROOT).filter(isCodexSkillsFile), []);
});

test("the codex/skills check sees a codex/skills folder and nothing else", () => {
  assert.equal(isCodexSkillsFile(`${PLUGIN_FOLDER}/codex/skills/a/SKILL.md`), true);
  assert.equal(isCodexSkillsFile("codex/skills"), true);
  assert.equal(isCodexSkillsFile(`${SKILL_FOLDER}/assets/codex/calmer.rules`), false);
  assert.equal(isCodexSkillsFile(`${PLUGIN_FOLDER}/skills/calmer-doctor/SKILL.md`), false);
});

test("the skeleton check names a folder with no file below it and takes no folder by name prefix", () => {
  assert.deepEqual(foldersWithoutFiles(["a/b/.gitkeep", "a/cd/x"], ["a/b", "a/c", "a/e"]), ["a/c", "a/e"]);
});

test("the skill folder holds the scripts skeleton", () => {
  assert.deepEqual(foldersWithoutFiles(filesOf(REPO_ROOT), SCRIPT_FOLDERS), []);
});

test("the skill folder holds every assets subfolder of the layout", () => {
  assert.deepEqual(foldersWithoutFiles(filesOf(REPO_ROOT), ASSET_FOLDERS), []);
});

test("the secret dataset has one folder, assets/data/secrets, and assets has no secrets folder of its own", () => {
  const files = filesOf(REPO_ROOT);
  assert.deepEqual(files.filter((file) => file.startsWith(`${SKILL_FOLDER}/assets/secrets/`)), []);
  assert.equal(files.some((file) => file.startsWith(`${SKILL_FOLDER}/assets/data/secrets/`)), true);
});

test("the data folder holds overlap-topics.json, review-people.json, secrets and unicode, and no other file or folder", () => {
  assert.deepEqual(entriesOf(filesOf(REPO_ROOT), `${SKILL_FOLDER}/assets/data`), ["overlap-topics.json", "review-people.json", "secrets", "unicode"]);
});

test("the entries check names a placeholder file, a stray file and a folder, each once", () => {
  assert.deepEqual(entriesOf(["d/.gitkeep", "d/a.json", "d/b/c.json", "d/b/e.json", "d2/x.json", "e/y.json"], "d"), [".gitkeep", "a.json", "b"]);
});

test("the root package is the public scoped package with the calmer bin", () => {
  const manifest = readRepoJson("package.json");
  assert.equal(manifest.name, "@ctxr/calmer");
  assert.deepEqual(manifest.bin, { calmer: `${SKILL_FOLDER}/scripts/calmer.mjs` });
  assert.notEqual(manifest.private, true);
  assert.deepEqual(manifest.publishConfig, { access: "public", provenance: true });
});
