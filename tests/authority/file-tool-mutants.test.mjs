import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const MODULE = join(HERE, "..", "..", "plugins", "calmer", "skills", "calmer", "scripts", "core", "authority", "rows-file-tools.mjs");

const MUTANTS = [
  { name: "the switch file is not protected", from: 'if (typeof context.calmerHome === "string" && context.calmerHome !== "") files.push(', to: "if (false) files.push(" },
  { name: "the sentinel is not protected", from: 'const files = [join(account, ".calmer.configured")];', to: "const files = [];" },
  { name: "NotebookEdit is not a file tool", from: '"notebookedit", ', to: "" },
  { name: "MultiEdit is not a file tool", from: '"multiedit", ', to: "" },
  { name: "apply_patch is not a file tool", from: ', "apply_patch"])', to: "])" },
  { name: "the OMP lower-case edit is not a file tool", from: 'new Set(["edit", "write", ', to: 'new Set(["Edit", "Write", ' },
  { name: "the Claude capitalised tool names do not match", from: "FILE_TOOLS.has(unit.tool.toLowerCase())", to: "FILE_TOOLS.has(unit.tool)" },
  { name: "a read tool is a file tool", from: ', "apply_patch"])', to: ', "apply_patch", "read"])' },
  { name: "the physical path is not compared", from: "[resolve(absolute), physicalPath(absolute, realpath)]", to: "[resolve(absolute)]" },
  { name: "dot-dot is cut before the links are followed", from: "const { root } = parse(absolute);", to: "const { root } = parse((absolute = resolve(absolute)));" },
  { name: "paths are compared with their case", from: ".map((path) => path.toLowerCase())", to: ".map((path) => path)" },
  { name: "a relative path is read against the account", from: "isAbsolute(context.cwd) ? context.cwd : account", to: "false ? context.cwd : account" },
  { name: "a tilde is not expanded", from: 'path.startsWith("~/") ? join(account, path.slice(2)) : path', to: "path" },
  { name: "the realpath of the context is ignored", from: "context.realpath ?? realpathSync.native", to: "realpathSync.native" },
  { name: "a null from the realpath is read as a path", from: "current = realpath(next) ?? next;", to: "current = realpath(next);" },
  { name: "the row needs a repository that is set up", from: 'if (typeof unit.path !== "string" || unit.path === "") return false;', to: 'if (typeof unit.path !== "string" || unit.path === "" || context.repo == null) return false;' },
];

function build() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "file-tool-mutant-")));
  const account = join(root, "account");
  const calmerHome = join(account, ".calmer");
  mkdirSync(join(calmerHome, "state"), { recursive: true });
  mkdirSync(join(account, "work"), { recursive: true });
  writeFileSync(join(account, ".calmer.configured"), calmerHome);
  writeFileSync(join(calmerHome, "state", "switch.json"), "{}");
  symlinkSync(join(calmerHome, "state"), join(account, "work", "state-link"));
  symlinkSync(account, join(root, "account-link"));
  return { root, account, calmerHome };
}

async function load(mutant, root) {
  const staged = join(root, "rows-file-tools.mjs");
  const real = pathToFileURL(join(dirname(MODULE), "reason-text.mjs")).href;
  writeFileSync(staged, readFileSync(MODULE, "utf8").replace('from "./reason-text.mjs"', `from "${real}"`));
  if (mutant !== null) {
    const source = readFileSync(staged, "utf8");
    assert.equal(source.includes(mutant.from), true, `the mutated text is gone: ${mutant.from}`);
    writeFileSync(staged, source.replace(mutant.from, mutant.to));
  }
  return (await import(pathToFileURL(staged).href)).rows[0];
}

function surveyFailures(row, { root, account, calmerHome }) {
  const failures = [];
  const context = { account, calmerHome, cwd: join(account, "work") };
  const expect = (label, tool, path, expected, ctx = context) => {
    let outcome;
    try {
      outcome = row.match({ tool, path }, ctx) !== null;
    } catch {
      outcome = "threw";
    }
    if (outcome !== expected) failures.push(label);
  };
  for (const tool of ["Edit", "Write", "MultiEdit", "NotebookEdit", "apply_patch", "edit", "write"]) {
    expect(`${tool} sentinel`, tool, join(account, ".calmer.configured"), true);
    expect(`${tool} switch`, tool, join(calmerHome, "state", "switch.json"), true);
  }
  expect("tilde", "Edit", "~/.calmer.configured", true);
  expect("relative", "Edit", "../.calmer.configured", true);
  expect("linked folder", "Write", `${account}/work/state-link/../state/switch.json`, true);
  expect("linked home", "Write", join(root, "account-link", ".calmer.configured"), true);
  expect("case", "Write", join(account, ".Calmer.Configured"), true, { ...context, realpath: (path) => path });
  expect("case of the switch file", "Write", join(calmerHome, "State", "Switch.JSON"), true, { ...context, realpath: (path) => path });
  expect("no repository", "Write", join(account, ".calmer.configured"), true, { ...context, repo: null, authority: "never" });
  expect("injected realpath", "Write", join(account, "work", "alias"), true, { ...context, realpath: (path) => (path.endsWith("alias") ? join(account, ".calmer.configured") : path) });
  expect("null realpath", "Write", `${account}/work/missing/../../.calmer.configured`, true, { ...context, realpath: (path) => (existsSync(path) ? realpathSync.native(path) : null) });
  expect("reader", "Read", join(account, ".calmer.configured"), false);
  expect("near miss", "Write", join(account, ".calmer.configured.bak"), false);
  expect("other file", "Write", join(calmerHome, "config.json"), false);
  return failures;
}

test("the unmutated row passes every probe", async () => {
  const fixture = build();
  try {
    assert.deepEqual(surveyFailures(await load(null, fixture.root), fixture), []);
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
});

for (const mutant of MUTANTS) {
  test(`M160: ${mutant.name}`, async () => {
    const fixture = build();
    try {
      const failures = surveyFailures(await load(mutant, fixture.root), fixture);
      assert.equal(failures.length > 0, true, `no probe noticed the mutant "${mutant.name}"`);
    } finally {
      rmSync(fixture.root, { recursive: true, force: true });
    }
  });
}
