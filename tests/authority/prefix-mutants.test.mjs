import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SKILL = join(HERE, "..", "..", "plugins", "calmer", "skills", "calmer");
const FIXTURE = join(HERE, "..", "fixtures", "live", "git", "git-options-2.56.1.json");
const MODULES = ["options.mjs", "option-tables.mjs"];
const GUARD_FILES = ["git-options.json", "gh-options.json", "wget-options.json"];

const MUTANTS = [
  { name: "the matcher needs three characters", file: "options.mjs", from: 'if (style !== "git") return UNKNOWN;', to: 'if (style !== "git" || base.length < 3) return UNKNOWN;' },
  { name: "the matcher needs two characters", file: "options.mjs", from: 'if (command === null || base === "") return UNKNOWN;', to: 'if (command === null || base.length < 2) return UNKNOWN;' },
  { name: "an ambiguous prefix names its first candidate only", file: "options.mjs", from: "const names = [...new Set(found.map((entry) => entry.name))];", to: "const names = [found[0].name];" },
  { name: "an ambiguous prefix names nothing", file: "options.mjs", from: "if (found.length === 0) return UNKNOWN;", to: "if (found.length !== 1) return UNKNOWN;" },
  { name: "a full name no longer wins over longer names", file: "options.mjs", from: "if (exact !== undefined) return {", to: "if (false) return {" },
  { name: "a prefix may sit anywhere in the name", file: "options.mjs", from: "entry.name.startsWith(base)", to: "entry.name.includes(base)" },
  { name: "negations are not option names", file: "option-tables.mjs", from: "if (option.negatable === true)", to: "if (false)" },
  { name: "gh abbreviates like git", file: "options.mjs", from: 'if (style !== "git") return UNKNOWN;', to: "if (false) return UNKNOWN;" },
];

function stage(mutant) {
  const root = mkdtempSync(join(tmpdir(), "prefix-mutant-"));
  const authority = join(root, "scripts", "core", "authority");
  const guard = join(root, "assets", "guard");
  mkdirSync(authority, { recursive: true });
  mkdirSync(guard, { recursive: true });
  for (const name of MODULES) cpSync(join(SKILL, "scripts", "core", "authority", name), join(authority, name));
  for (const name of GUARD_FILES) cpSync(join(SKILL, "assets", "guard", name), join(guard, name));
  if (mutant !== null) {
    const path = join(authority, mutant.file);
    const source = readFileSync(path, "utf8");
    assert.equal(source.includes(mutant.from), true, `the mutated text is gone from ${mutant.file}: ${mutant.from}`);
    writeFileSync(path, source.replace(mutant.from, mutant.to));
  }
  return { root, authority };
}

async function load(mutant) {
  const { root, authority } = stage(mutant);
  try {
    const { loadTables } = await import(pathToFileURL(join(authority, "option-tables.mjs")).href);
    const { resolveLong } = await import(pathToFileURL(join(authority, "options.mjs")).href);
    return { tables: loadTables(), resolveLong };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const bare = (name) => name.replace(/^--/, "");

function fixtureFailures({ tables, resolveLong }) {
  const fixture = JSON.parse(readFileSync(FIXTURE, "utf8"));
  const failures = [];
  let rows = 0;
  for (const [verb, entry] of Object.entries(fixture.verbs)) {
    const command = tables.git.verbs.get(verb);
    if (command === undefined) continue;
    for (const [forbidden, info] of Object.entries(entry.forbidden)) {
      for (const row of info.prefixes) {
        rows += 1;
        const names = resolveLong(command, bare(row.prefix), "git").names;
        const tag = `${verb} ${forbidden} ${row.prefix}`;
        const resolvesToIt = row.git === "parses" && row.resolvesTo === bare(forbidden);
        if ((resolvesToIt || row.git === "ambiguous") && !names.includes(bare(forbidden))) failures.push(`${tag}: it abbreviates ${forbidden}`);
        for (const other of row.ambiguousBetween ?? []) if (!names.includes(bare(other))) failures.push(`${tag}: ambiguous with ${other}`);
      }
    }
  }
  if (rows < 150) failures.push(`only ${rows} fixture rows were read`);
  return failures;
}

function probeFailures({ tables, resolveLong }) {
  const failures = [];
  const expect = (label, actual, expected) => {
    if (JSON.stringify(actual) !== JSON.stringify(expected)) failures.push(`${label}: ${JSON.stringify(actual)}`);
  };
  const commit = tables.git.verbs.get("commit");
  const push = tables.git.verbs.get("push");
  const merge = tables.gh.commands.get("pr merge");
  expect("commit all", resolveLong(commit, "all", "git").names, ["all"]);
  expect("commit ce", resolveLong(commit, "ce", "git").names, []);
  expect("push e", resolveLong(push, "e", "git").names, ["exec"]);
  expect("push de", resolveLong(push, "de", "git").names, ["delete"]);
  expect("push force-w", resolveLong(push, "force-w", "git").names, ["force-with-lease"]);
  expect("push f", resolveLong(push, "f", "git").names.includes("force"), true);
  const negated = commit.options.find((option) => option.long === "allow-empty-message");
  expect("negated full", resolveLong(commit, `no-${negated.long}`, "git").names, [`no-${negated.long}`]);
  expect("negated prefix", resolveLong(commit, `no-${negated.long.slice(0, -1)}`, "git").names.includes(`no-${negated.long}`), true);
  expect("gh adm", resolveLong(merge, "adm", "gh").names, []);
  expect("gh admin", resolveLong(merge, "admin", "gh").names, ["admin"]);
  return failures;
}

const survey = (matcher) => [...fixtureFailures(matcher), ...probeFailures(matcher)];

test("the unmutated matcher agrees with every row of the git 2.56.1 fixture", async () => {
  assert.deepEqual(survey(await load(null)), []);
});

for (const mutant of MUTANTS) {
  test(`mutant: ${mutant.name}`, async () => {
    const failures = survey(await load(mutant));
    assert.equal(failures.length > 0, true, `no test noticed the mutant "${mutant.name}"`);
  });
}
