import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { limitLines } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/limits.mjs";
import { doctorWorld } from "./lib/world.mjs";

const README_PATH = new URL("../../README.md", import.meta.url);
const SECTION = "## The honest limit";
const ALL_CLIENTS = Object.freeze(["claude", "codex", "omp"]);
const KEY_LENGTH = 50;
const BULLETS_STILL_IN_OTHER_MARKUP = Object.freeze([
  "The locks read the text of a command; a program th",
  "What holds against that is on the server: a token ",
  "A program that your agent starts and detaches from",
  "The first record of node, git and gh is made from ",
  "Another plugin's hook for the same event can show ",
  "A file or a ref that was checked can change before",
  "A review bot that acts on comments can be told by ",
  "A review bot that reviews only the new commits may",
  "The scoped wait of 14 days for a dependency-bot me",
  "A test file or a package script that writes a prot",
  "A pull request rule on your default branch does no",
  "In the Calmer repository, the check that no admin ",
  "In the Calmer repository, the files that only the ",
  "A program that is named like a reader (a copy of c",
  "A git checkout -B, git switch -C, git rebase or gi",
  "A program that starts another program and is not o",
  "A program that runs the text that it is given and ",
  "A PowerShell cmdlet that starts a program or a scr",
  "A curl older than 8.6.0 accepts a unique prefix of",
  "The wget options that Calmer reads are the 172 lon",
  "A curl or wget call with no data option, no Author",
  "A call that names its repository or folder with a ",
  "A folder that XDG_CONFIG_HOME, XDG_STATE_HOME, GH_",
  "Below XDG_CONFIG_HOME only the gh, fish and git fo",
  "A call with more than 512 files is too large for C",
  "A path that a tool call names in a field that Calm",
  "Text inside `$(( ))`, `(( ))` or `$[ ]` is searche",
  "A `case` statement inside `$( )`, `<( )` or `>( )`",
  "A backslash and a newline between `$` and `(` or `",
  "A call that takes the scanner more than 8,000,000 ",
  "The text that a program prints when it runs is not",
  "A value that a call builds out of sight is not rea",
  "A prompt variable that your shell start-up file, t",
  "`${x@P}`, `${(%%)x}` and `print -P` with a `$` or ",
  "A brace word with more than 4,096 characters or mo",
  "A write to a skill, slash command or prompt templa",
  "A path that a program works out for itself, reads ",
  "A text that your agent writes freely outside a rev",
]);
const LINK_SYNTAX = /\[[^\]]+\]\([^)\s]+\)/;

const readmeBullets = () => {
  const lines = readFileSync(README_PATH, "utf8").split("\n");
  const start = lines.indexOf(SECTION);
  assert.notEqual(start, -1, `README has no section ${SECTION}`);
  const end = lines.findIndex((line, index) => index > start && line.startsWith("## "));
  return lines.slice(start + 1, end === -1 ? lines.length : end).filter((line) => line.startsWith("- ")).map((line) => line.slice(2));
};

const doctorLines = (t) => limitLines(doctorWorld(t, { names: ALL_CLIENTS }).ports)[0].details;

const keyOf = (bullet) => bullet.slice(0, KEY_LENGTH);

test("a README limit bullet is a doctor limit line character for character, backticks, link syntax and final period included, apart from the listed bullets that were written in other markup before this test", (t) => {
  const lines = doctorLines(t);
  const keys = readmeBullets().filter((bullet) => !lines.includes(bullet)).map(keyOf);
  assert.deepEqual(
    keys.filter((key) => !BULLETS_STILL_IN_OTHER_MARKUP.includes(key)),
    [],
    "these README limit bullets differ from every doctor line in a character and are not on the list: write a new or changed limit sentence in the same characters in the README and in doctor",
  );
});

test("each key of the list of bullets in other markup starts exactly one README limit bullet, so a removed or reworded bullet leaves the list", () => {
  const bullets = readmeBullets();
  assert.deepEqual(BULLETS_STILL_IN_OTHER_MARKUP.filter((key) => bullets.filter((bullet) => keyOf(bullet) === key).length !== 1), []);
  assert.equal(new Set(BULLETS_STILL_IN_OTHER_MARKUP).size, BULLETS_STILL_IN_OTHER_MARKUP.length);
  assert.ok(BULLETS_STILL_IN_OTHER_MARKUP.every((key) => key.length === KEY_LENGTH));
});

test("a README limit bullet holds no link syntax, so the parity test has no link target to ignore", () => {
  assert.deepEqual(readmeBullets().filter((bullet) => LINK_SYNTAX.test(bullet)).map((bullet) => bullet.slice(0, 80)), []);
});
