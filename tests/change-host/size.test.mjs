import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { guideLines, sizeRuleLines } from "../../plugins/calmer/skills/calmer/scripts/core/size/guide.mjs";
import { LIMITS, SPLITTING_GUIDE } from "../../plugins/calmer/skills/calmer/scripts/core/size/limits.mjs";
import { globMatches, isExcluded, measure } from "../../plugins/calmer/skills/calmer/scripts/core/size/measure.mjs";
import { sizeFor, sizeVerdict } from "../../plugins/calmer/skills/calmer/scripts/core/size/verdict.mjs";
import { parseNumstat, workingDiff } from "../../plugins/calmer/skills/calmer/scripts/core/size/working-diff.mjs";
import { createGit } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/git.mjs";
import { REPO } from "../tools/classify-operations.mjs";
import { growsLinearly } from "./glob-steps.mjs";

const file = (path, additions, deletions = 0) => ({ path, additions, deletions });
const spread = (count, lines = 1) => Array.from({ length: count }, (_, at) => file(`f${at}.mjs`, lines));

test("a change counts added and deleted lines and files, and names the largest files first", () => {
  const measured = measure([file("small.mjs", 3, 1), file("big.mjs", 280, 20), file("mid.mjs", 50), file("a.mjs", 4), file("b.mjs", 4), file("c.mjs", 4), file("d.mjs", 4)]);
  assert.deepEqual([measured.lines, measured.files, measured.excluded], [370, 7, 0]);
  assert.deepEqual(measured.largest.map((entry) => [entry.path, entry.lines]), [["big.mjs", 300], ["mid.mjs", 50], ["a.mjs", 4], ["b.mjs", 4], ["c.mjs", 4]]);
});

test("a declared exclusion is not in the total, wherever the file sits, and a binary file counts as a file of no lines", () => {
  const files = [file("package-lock.json", 900, 100), file("web/package-lock.json", 50), file("dist/app.js", 40), file("src/deep/gen.lock", 20), file("src/a.mjs", 10), { path: "logo.png", additions: null, deletions: null }];
  const measured = measure(files, ["package-lock.json", "dist/**", "**/*.lock"]);
  assert.deepEqual([measured.lines, measured.files, measured.excluded], [10, 2, 4]);
  assert.equal(measure(files, []).files, 6);
});

test("globs: a name without a slash matches anywhere, a path matches from the root, and regex characters are plain", () => {
  assert.equal(isExcluded("a/b/yarn.lock", ["yarn.lock"]), true);
  assert.equal(isExcluded("a/b/yarn.lock", ["b/yarn.lock"]), false);
  assert.equal(isExcluded("a/b/yarn.lock", ["a/**/yarn.lock"]), true);
  assert.equal(isExcluded("a/yarn.lock", ["a/**/yarn.lock"]), true);
  assert.equal(isExcluded("src/x.test.mjs", ["*.test.mjs"]), true);
  assert.equal(isExcluded("src/xtestxmjs", ["*.test.mjs"]), false);
  assert.equal(isExcluded("a+b(1).txt", ["a+b(1).txt"]), true);
  assert.equal(isExcluded("ab.txt", ["a+b.txt"]), false);
  assert.equal(globMatches("docs/*.md", "docs/a/b.md"), false);
  assert.equal(globMatches("docs/*.md", "docs/b.md"), true);
  assert.equal(globMatches("**", "a/b/c"), true);
  assert.equal(globMatches("a/**", "a"), true);
  assert.equal(globMatches("a/**/b/**", "a/x/y/b"), true);
  assert.equal(globMatches("a?c", "abc"), true);
  assert.equal(globMatches("a?c", "ac"), false);
});

test("a pattern that is empty, not text or too long is refused", () => {
  for (const bad of ["", 7, null, "a".repeat(201)]) assert.throws(() => globMatches(bad, "a"), TypeError, String(bad));
});

test("a hostile path stays false against many wildcards", () => {
  assert.equal(isExcluded(`${"a/".repeat(2000)}x`, ["**/**/**/**/**/**/y"]), false);
  assert.equal(isExcluded(`${"a/".repeat(250)}x`, ["**/**/**/**/**/**/y"]), false);
  assert.equal(isExcluded("a".repeat(4000), ["*a*a*a*a*a*a*a*b"]), false);
});

test("matching a hostile path against many wildcards grows no faster than linearly with its length", () => {
  const manySegments = (size) => ({ pattern: "**/**/**/**/**/**/y", segments: [...Array(size).fill("a"), "x"] });
  const oneLongSegment = (size) => ({ pattern: "*a*a*a*a*a*a*a*b", segments: ["a".repeat(2 * size)] });
  assert.equal(growsLinearly(manySegments, 60), true);
  assert.equal(growsLinearly(oneLongSegment, 1000), true);
});

test("warn mode warns above 200 lines or 10 files, says more above 400 or 20, and always exits 0", () => {
  assert.deepEqual([LIMITS.warn, LIMITS.loud], [{ lines: 200, files: 10 }, { lines: 400, files: 20 }]);
  const run = (files) => sizeVerdict({ mode: "warn", measured: measure(files) });
  assert.deepEqual([run(spread(10, 20)).level, run(spread(10, 20)).exit], ["ok", 0]);
  assert.deepEqual([run(spread(1, 201)).level, run(spread(11, 1)).level, run(spread(1, 400)).level, run(spread(20, 1)).level], ["warn", "warn", "warn", "warn"]);
  const quiet = run([file("a.mjs", 250)]);
  assert.deepEqual([quiet.level, quiet.exit], ["warn", 0]);
  assert.match(quiet.lines.join("\n"), /larger than 200 lines or 10 files/);
  const loud = run([file("a.mjs", 500)]);
  assert.deepEqual([loud.level, loud.exit], ["loud", 0]);
  assert.match(loud.lines.join("\n"), /much larger than 400 lines or 20 files/);
  assert.equal(run(spread(21, 1)).level, "loud");
});

test("block mode exits 3 only above 400 lines or 20 files and says to split first", () => {
  const run = (files) => sizeVerdict({ mode: "block", measured: measure(files) });
  assert.deepEqual([run(spread(1, 400)).exit, run(spread(20, 1)).exit, run(spread(1, 300)).exit], [0, 0, 0]);
  const over = run(spread(21, 1));
  assert.equal(over.exit, 3);
  assert.match(over.lines.join("\n"), /over the limit of 400 lines or 20 files: split the work/);
  assert.equal(run([file("a.mjs", 401)]).exit, 3);
});

test("off prints nothing and exits 0 whatever the size", () => {
  const verdict = sizeVerdict({ mode: "off", measured: measure(spread(300, 100)) });
  assert.deepEqual([verdict.exit, verdict.level, verdict.lines], [0, "silent", []]);
});

test("the size line says at least when the file list was cut and names what was excluded", () => {
  const cut = sizeVerdict({ mode: "warn", measured: measure([file("a.mjs", 5), file("lock.json", 99)], ["lock.json"]), complete: false });
  assert.equal(cut.lines[0], "size: at least 5 changed lines in 1 files, 1 excluded");
});

test("the warning points to the guide unless the guide is off, and off leaves no word of it anywhere", () => {
  const measured = measure([file("a.mjs", 500)]);
  const on = sizeVerdict({ mode: "warn", measured, guide: true }).lines.join("\n");
  assert.match(on, new RegExp(`if you have no rule of your own for splitting, the default guide is ${SPLITTING_GUIDE}`));
  const off = sizeVerdict({ mode: "warn", measured, guide: false }).lines.join("\n");
  assert.doesNotMatch(off, /guide|splitting\.md|rule of your own/i);
  assert.deepEqual(guideLines("off"), []);
  assert.ok(guideLines("on").length >= 1 && guideLines("on").length <= 2);
  assert.match(guideLines("on").join("\n"), /your own rules come first/);
});

test("sizeFor composes the measurement and the verdict from the settings for the off, warn and block modes", () => {
  const settings = (sizeMode, extra = {}) => ({ sizeMode, exclude: ["lock.json"], guide: "on", ...extra });
  const files = [file("a.mjs", 450), file("lock.json", 900)];
  const off = sizeFor(settings("off"), { files, complete: true });
  assert.deepEqual([off.verdict.exit, off.verdict.level, off.verdict.lines], [0, "silent", []]);
  const warn = sizeFor(settings("warn"), { files, complete: true });
  assert.deepEqual([warn.verdict.exit, warn.verdict.level], [0, "loud"]);
  assert.equal(warn.verdict.lines[0], "size: 450 changed lines in 1 files, 1 excluded");
  const block = sizeFor(settings("block"), { files, complete: false });
  assert.deepEqual([block.verdict.exit, block.verdict.level], [3, "loud"]);
  assert.equal(block.verdict.lines[0], "size: at least 450 changed lines in 1 files, 1 excluded");
  assert.deepEqual([block.measured.lines, block.measured.files, block.measured.excluded], [450, 1, 1]);
  assert.match(sizeFor(settings("warn", { guide: "off" }), { files, complete: true }).verdict.lines.join("\n"), /^((?!guide).)*$/s);
});

test("the splitting reference opens with the four levels in order, calls itself a default and has no hard wording", () => {
  const text = readFileSync(join(REPO, "plugins/calmer/skills/calmer/assets/documents/change-host/splitting.md"), "utf8");
  const head = text.split("\n").slice(0, 12).join("\n");
  const at = ["Your request in the chat", "repository's rules", "size setting", "default method"].map((phrase) => head.indexOf(phrase));
  assert.ok(at.every((place) => place >= 0), head);
  assert.deepEqual([...at].sort((left, right) => left - right), at);
  assert.match(text, /default/i);
  assert.match(text, /if you have no rule of your own/);
  assert.doesNotMatch(text, /\b(must|never|always|shall)\b/i);
});

test("the splitting reference is about 120 lines of text and names the numbers and settings it explains", () => {
  const text = readFileSync(join(REPO, "plugins/calmer/skills/calmer", SPLITTING_GUIDE), "utf8");
  const lines = text.trimEnd().split("\n").length;
  assert.ok(lines >= 100 && lines <= 140, `${lines} lines`);
  for (const word of [String(LIMITS.warn.lines), String(LIMITS.warn.files), String(LIMITS.loud.lines), String(LIMITS.loud.files), "size.mode", "size.exclude", "calmer pr check", "calmer split", "calmer stack status"]) assert.ok(text.includes(word), word);
});

test("a rule about pull request size in the user's own files is listed with its place and nothing else is", () => {
  const found = sizeRuleLines([
    { path: "AGENTS.md", text: "# Rules\nKeep pull requests under 300 lines.\nUse tabs." },
    { path: "CONTRIBUTING.md", text: "Please open small PRs and split big work.\nThe size of the logo is fixed." },
    { path: "docs/x.md", text: "A pull request template lives in .github." },
  ]);
  assert.deepEqual(found, ["AGENTS.md:2: Keep pull requests under 300 lines.", "CONTRIBUTING.md:1: Please open small PRs and split big work."]);
  assert.deepEqual(sizeRuleLines([]), []);
});

test("numstat records parse and a binary file is zero lines", () => {
  assert.deepEqual(parseNumstat("3\t1\ta.mjs\0-\t-\tlogo.png\0\0"), [{ path: "a.mjs", additions: 3, deletions: 1 }, { path: "logo.png", additions: 0, deletions: 0 }]);
  assert.deepEqual(parseNumstat(""), []);
});

const sh = (cwd, tool, ...args) => {
  const result = spawnSync(tool, args, { cwd, encoding: "utf8", env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" } });
  assert.equal(result.status, 0, `${tool} ${args.join(" ")}: ${result.stderr}`);
  return result.stdout;
};
const gitOf = () => createGit({ exec: { run: (tool, args, options = {}) => spawnSync(tool, args, { cwd: options.cwd, encoding: "utf8" }) } });
const lines = (count) => `${Array.from({ length: count }, (_, at) => `line ${at}`).join("\n")}\n`;

function repository(t) {
  const dir = mkdtempSync(join(tmpdir(), "size-repo-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const work = join(dir, "work");
  mkdirSync(work);
  sh(work, "git", "init", "-q", "-b", "main");
  writeFileSync(join(work, "keep.mjs"), lines(5));
  sh(work, "git", "add", ".");
  sh(work, "git", "commit", "-q", "-m", "init");
  return { dir, work };
}

test("the working diff counts tracked edits and untracked files before any commit, and names the biggest file first", (t) => {
  const { work } = repository(t);
  writeFileSync(join(work, "keep.mjs"), lines(305));
  writeFileSync(join(work, "new-a.mjs"), lines(7));
  writeFileSync(join(work, "package-lock.json"), lines(1000));
  const diff = workingDiff({ git: gitOf(), cwd: work });
  assert.equal(diff.complete, true);
  const measured = measure(diff.files, ["package-lock.json"]);
  assert.deepEqual(measured.largest.map((entry) => [entry.path, entry.lines]), [["keep.mjs", 300], ["new-a.mjs", 7]]);
  assert.deepEqual([measured.lines, measured.files, measured.excluded], [307, 2, 1]);
});

test("the working diff of a branch counts its commits against the default branch and ignores ignored files", (t) => {
  const { dir, work } = repository(t);
  sh(dir, "git", "init", "-q", "--bare", "origin.git");
  sh(work, "git", "remote", "add", "origin", join(dir, "origin.git"));
  sh(work, "git", "push", "-q", "origin", "main");
  sh(work, "git", "remote", "set-head", "origin", "main");
  sh(work, "git", "switch", "-q", "-c", "feature");
  writeFileSync(join(work, "feature.mjs"), lines(250));
  writeFileSync(join(work, ".gitignore"), "ignored.txt\n");
  sh(work, "git", "add", ".");
  sh(work, "git", "commit", "-q", "-m", "feature");
  writeFileSync(join(work, "ignored.txt"), lines(900));
  const measured = measure(workingDiff({ git: gitOf(), cwd: work }).files);
  assert.deepEqual([measured.lines, measured.files], [251, 2]);
});

test("an untracked file counts its lines whether or not the last line ends with a newline, and a binary, an empty and a dash-named file are safe", (t) => {
  const { work } = repository(t);
  writeFileSync(join(work, "a.txt"), "one\ntwo\n");
  writeFileSync(join(work, "b.txt"), "one\ntwo");
  writeFileSync(join(work, "c.bin"), Buffer.from([1, 2, 0, 3, 10]));
  writeFileSync(join(work, "d.txt"), "");
  writeFileSync(join(work, "--stat"), "x\n");
  writeFileSync(join(work, "sp ace.txt"), "x\ny\nz\n");
  const files = Object.fromEntries(workingDiff({ git: gitOf(), cwd: work }).files.map((entry) => [entry.path, entry.additions]));
  assert.deepEqual(files, { "a.txt": 2, "b.txt": 2, "c.bin": 0, "d.txt": 0, "--stat": 1, "sp ace.txt": 3 });
});

test("a folder that is not a repository gives no diff, and a very long untracked list is marked cut", (t) => {
  const bare = mkdtempSync(join(tmpdir(), "size-none-"));
  t.after(() => rmSync(bare, { recursive: true, force: true }));
  assert.equal(workingDiff({ git: gitOf(), cwd: bare }), null);
  const { work } = repository(t);
  for (let at = 0; at < 205; at += 1) writeFileSync(join(work, `u${at}.txt`), "x\n");
  const diff = workingDiff({ git: gitOf(), cwd: work });
  assert.deepEqual([diff.files.length, diff.complete], [200, false]);
});
