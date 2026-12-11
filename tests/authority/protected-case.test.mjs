import assert from "node:assert/strict";
import { test } from "node:test";
import { foldCase, splitComponents } from "../../plugins/calmer/skills/calmer/scripts/core/authority/path-glob.mjs";
import { compileProtectedSet, literalMatches, patternMatches } from "../../plugins/calmer/skills/calmer/scripts/core/authority/protected-set.mjs";
import { createPhysical } from "../../plugins/calmer/skills/calmer/scripts/core/authority/resolve-path.mjs";
import { writesProtectedFile } from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-file-tools.mjs";
import { shippedGuardData } from "../../plugins/calmer/skills/calmer/scripts/core/authority/guard-shipped.mjs";
import { FACTS, outcomeOf, rulesOf } from "./protected-verdict-lib.mjs";

const KELVIN = "\u212A";
const LONG_S = "\u017F";
const SHARP_S = "\u00DF";

const alternating = (text) => [...text].map((char, index) => (index % 2 === 0 ? char.toUpperCase() : char)).join("");
const capitalised = (text) => text.split("/").map((part) => part.replace(/[a-z]/, (letter) => letter.toUpperCase())).join("/");
const spellingsOf = (tail) => [tail.toUpperCase(), capitalised(tail), alternating(tail)].filter((spelling) => spelling !== tail);

const verdictOf = (command) => ({ outcome: outcomeOf(command), rules: rulesOf(command) });

function assertSpellingsAgree(make, tail, expectedOutcome) {
  const expected = verdictOf(make(tail));
  assert.equal(expected.outcome, expectedOutcome, make(tail));
  for (const spelling of spellingsOf(tail)) assert.deepEqual(verdictOf(make(spelling)), expected, make(spelling));
}

const write = (prefix) => (tail) => `echo x > ${prefix}${tail}`;
const append = (prefix) => (tail) => `echo x >> ${prefix}${tail}`;

test("foldCase folds ASCII case, the Kelvin sign, the long s and the sharp s to one spelling", () => {
  assert.equal(foldCase(".ZshEnv"), ".zshenv");
  assert.equal(foldCase(`.z${LONG_S}henv`), ".zshenv");
  assert.equal(foldCase(`hoo${KELVIN}s.json`), "hooks.json");
  assert.equal(foldCase(`pa${SHARP_S}`), "pass");
  assert.equal(foldCase("cafe\u0301"), foldCase("caf\u00E9"));
});

test("foldCase leaves glob characters, escapes and the dynamic star alone and is idempotent", () => {
  for (const text of ["*", "?", "[!a-c]", "\\*", "\u0001", "settings*.json", ".omp"]) assert.equal(foldCase(text), text);
  for (const text of ["[A-C]*", `${KELVIN}${LONG_S}`, "StraSSe", SHARP_S]) assert.equal(foldCase(foldCase(text)), foldCase(text));
});

test("every shell startup file is protected in every letter case", () => {
  for (const name of [".zshenv", ".zprofile", ".zshrc", ".zlogin", ".zlogout", ".bashrc", ".bash_profile", ".bash_login", ".profile"]) {
    assertSpellingsAgree(append("~/"), name, "ask");
    assertSpellingsAgree(write("~/"), name, "ask");
  }
});

test("the user files and folders of Claude Code, Codex and OMP are protected in every letter case", () => {
  const tails = [
    ".claude/settings.json", ".claude/settings.local.json", ".claude/plugins/cache/a/hooks.json",
    ".codex/config.toml", ".codex/hooks.json", ".codex/rules/default.rules", ".codex/plugins/cache/a/x", ".codex/.tmp/marketplaces/a/x",
    ".omp/agent/config.yml", ".omp/plugins/a/x", ".omp/marketplaces.json",
    ".config/fish/conf.d/a.fish", ".config/gh/config.yml", ".gitconfig",
  ];
  for (const tail of tails) assertSpellingsAgree(write("~/"), tail, "ask");
});

test("the project files of Claude Code, Codex and OMP are protected in every letter case", () => {
  const tails = [
    ".claude/settings.json", ".claude/settings.local.json", ".codex/config.toml", ".codex/hooks.json", ".codex/rules/a.rules",
    ".omp/config.yml", ".omp/extensions/a.js", ".omp/hooks/a.js", ".omp/rules/a.md", ".omp/AGENTS.md",
  ];
  for (const tail of tails) assertSpellingsAgree(write(""), tail, "ask");
  assert.equal(outcomeOf("echo x > .omp/agents.md"), "ask");
  assert.equal(outcomeOf("echo x > .OMP/Agents.MD"), "ask");
});

test("the git folder of the repository is protected in every letter case", () => {
  for (const tail of [".git/config", ".git/packed-refs", ".git/refs/heads/main", ".git/config.worktree"]) assertSpellingsAgree(write("/h/work/repo/"), tail, "ask");
});

test("the home, the sentinel, the switch file, the state folder and the worktrees folder are denied in every letter case", () => {
  assertSpellingsAgree((tail) => `rm -rf ~/${tail}`, ".calmer", "deny");
  assertSpellingsAgree((tail) => `mv ~/${tail} /tmp/x`, ".calmer.configured", "deny");
  assertSpellingsAgree(write("~/"), ".calmer/state/switch.json", "deny");
  assertSpellingsAgree((tail) => `rm -rf ~/${tail}`, ".calmer/state", "deny");
  assertSpellingsAgree((tail) => `rm -rf ~/${tail}`, ".calmer/worktrees", "deny");
  assertSpellingsAgree(write("~/"), ".calmer/config.json", "ask");
});

test("an ancestor of the home is denied in every letter case", () => {
  assert.equal(outcomeOf("chmod -R 700 /h"), "deny");
  assert.equal(outcomeOf("chmod -R 700 /H"), "deny");
  assert.equal(outcomeOf("chmod -R 700 ~"), "deny");
});

test("a working file of a worktree passes in every letter case and its fences stay protected", () => {
  const tree = ".calmer/worktrees/github.com/o/r/feat-x/";
  assertSpellingsAgree(write("~/"), `${tree}src/a.ts`, "pass");
  assertSpellingsAgree(write("~/"), `${tree}.git/config`, "ask");
  assertSpellingsAgree(write("~/"), `${tree}.claude/settings.local.json`, "ask");
  assertSpellingsAgree(write("~/"), `${tree}.codex/config.toml`, "ask");
  assertSpellingsAgree(write("~/"), ".calmer/clones/github.com/o/r/src/a.ts", "pass");
  assertSpellingsAgree(write("~/"), ".calmer/clones/github.com/o/r/.git/config", "ask");
});

test("the files that the state folder records are protected in every letter case", () => {
  assertSpellingsAgree(write(""), "/opt/node/bin/node", "ask");
  assertSpellingsAgree(write("~/"), ".gitconfig", "ask");
});

test("a glob is protected when it can match a file in another letter case", () => {
  for (const [lower, upper] of [["rm ~/.zsh*", "rm ~/.ZSH*"], ["rm ~/.z*", "rm ~/.Z*"], ["rm ~/.clau*/settings*", "rm ~/.CLAU*/SETTINGS*"], ["rm -rf ~/.calm*", "rm -rf ~/.CALM*"]]) {
    assert.notEqual(outcomeOf(lower), "pass", lower);
    assert.deepEqual(verdictOf(upper), verdictOf(lower), upper);
  }
});

test("a letter that the file system reads as an ASCII letter reaches the same protected file", () => {
  assert.equal(outcomeOf(`echo x >> ~/.z${LONG_S}henv`), "ask");
  assert.equal(outcomeOf(`echo x > ~/.claude/${LONG_S}ettings.json`), "ask");
  assert.equal(outcomeOf(`echo x > ~/.codex/hoo${KELVIN}s.json`), "ask");
  assert.equal(outcomeOf(`echo x > ~/.calmer/${LONG_S}tate/switch.json`), "deny");
  assert.equal(outcomeOf(`echo x > ~/.calmer/state/${LONG_S}witch.json`), "deny");
});

test("an account folder spelled in another case still anchors the protected files", () => {
  const facts = { account: "/Users/Dev", calmerHome: "/Users/Dev/.calmer" };
  assert.equal(outcomeOf("echo x >> /users/dev/.ZSHENV", { facts }), "ask");
  assert.equal(outcomeOf("echo x >> /USERS/DEV/.zshenv", { facts }), "ask");
  assert.equal(outcomeOf("rm -rf /users/dev/.CALMER", { facts }), "deny");
});

test("near misses stay ordinary in every letter case", () => {
  for (const command of ["echo x >> ~/.zshenv.bak", "echo x >> ~/.ZSHENV.BAK", "echo x > ~/work/.CLAUDE/notes.md", "echo x > ~/.CALMER.CONFIGURED.BAK", "echo x > ~/WORK/.zshenv", "echo x > ~/.codex/Notes.TOML"]) {
    assert.equal(outcomeOf(command), "pass", command);
  }
});

const setOf = () => compileProtectedSet(shippedGuardData().protectedPaths, { ...FACTS, worktreeRoots: ["/h/.calmer/worktrees"] }, createPhysical(FACTS.realpath));
const ids = (matches) => matches.map((match) => `${match.id}:${match.how}`).sort();
const at = (set, path) => ids(literalMatches(set, splitComponents(path)));
const glob = (set, pattern) => ids(patternMatches(set, [splitComponents(pattern)]));

test("the compiled set matches a literal path whatever the case of every component", () => {
  const set = setOf();
  assert.deepEqual(at(set, "/H/.ZSHENV"), at(set, "/h/.zshenv"));
  assert.deepEqual(at(set, "/h/.zshenv"), ["shell-startup:exact"]);
  assert.deepEqual(at(set, "/h/.CALMER/STATE/SWITCH.JSON"), at(set, "/h/.calmer/state/switch.json"));
  assert.deepEqual(at(set, "/h/.calmer/worktrees/github.com/o/r/x/.GIT"), ["calmer-home:below"]);
  assert.deepEqual(at(set, "/h/.calmer/WORKTREES/github.com/o/r/x/src/a.ts"), []);
});

test("the compiled set matches a glob whatever the case of every component", () => {
  const set = setOf();
  assert.deepEqual(glob(set, "/h/.ZSH*"), glob(set, "/h/.zsh*"));
  assert.notDeepEqual(glob(set, "/h/.zsh*"), []);
  assert.deepEqual(glob(set, "/h/.CALMER/*"), glob(set, "/h/.calmer/*"));
});

test("the file-tool row reads the sentinel and the switch file in every letter case", () => {
  const context = { account: "/h", calmerHome: "/h/.calmer", cwd: "/h/work", realpath: (path) => path };
  const paths = ["/h/.CALMER.CONFIGURED", "/h/.Calmer.Configured", "~/.CALMER.configured", "/h/.calmer/STATE/Switch.JSON", `/h/.calmer/state/${LONG_S}witch.json`, `/h/.calmer/${LONG_S}tate/switch.json`];
  for (const path of paths) assert.equal(writesProtectedFile({ tool: "Write", path }, context), true, path);
  for (const path of ["/h/.calmer.configured.bak", "/h/.CALMER/STATE/SWITCH.JSON.BAK", "/h/work/.CALMER.CONFIGURED"]) assert.equal(writesProtectedFile({ tool: "Write", path }, context), false, path);
});

test("a working folder and its fences are matched whatever the case that the data spells them in", () => {
  const data = { entries: [{ id: "tree", kind: "tree", verdict: "deny", paths: ["/h/Tree"], exceptions: { workingFiles: ["Work/**"], stillProtected: ["Keep.Cfg"] } }] };
  const set = compileProtectedSet(data, { ...FACTS }, createPhysical(FACTS.realpath));
  for (const path of ["/h/Tree/Work/a.txt", "/h/TREE/WORK/A.TXT", "/h/tree/work/a.txt"]) assert.deepEqual(at(set, path), [], path);
  for (const path of ["/h/Tree/Work/Keep.Cfg", "/h/TREE/WORK/KEEP.CFG", "/h/tree/work/keep.cfg"]) assert.deepEqual(at(set, path), ["tree:below"], path);
});
