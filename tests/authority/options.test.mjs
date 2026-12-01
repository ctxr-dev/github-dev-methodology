import assert from "node:assert/strict";
import { test } from "node:test";
import { lex } from "../../plugins/calmer/skills/calmer/scripts/core/authority/lexer.mjs";
import { dataSpans, hasOption, optionsNamed, readOptions, resolveLong } from "../../plugins/calmer/skills/calmer/scripts/core/authority/options.mjs";
import { shippedTables } from "../../plugins/calmer/skills/calmer/scripts/core/authority/option-tables.mjs";

const { git, gh } = shippedTables();
const wordsOf = (text) => lex(text).tokens.filter((token) => token.type === "word");
const readGit = (verb, text) => readOptions(wordsOf(text), git.verbs.get(verb), "git");
const readGh = (path, text) => readOptions(wordsOf(text), gh.commands.get(path), "gh");
const flatNames = (read) => read.options.flatMap((option) => option.names);
const valuesOf = (read) => read.values.map((word) => word.value);

test("a message value is data, even when it looks like a locked flag", () => {
  const read = readGit("commit", "-m --no-verify");
  assert.deepEqual(flatNames(read), ["message"]);
  assert.equal(read.options[0].value, "--no-verify");
  assert.equal(read.options[0].data, true);
  assert.deepEqual(read.operands, []);
  const quoted = readGit("commit", '-m "fix --no-verify"');
  assert.equal(hasOption(quoted.options, "no-verify"), false);
});

test("an option with no value on that verb leaves the next word readable", () => {
  for (const [verb, text] of [["rebase", "-m --no-verify"], ["am", "-m --no-verify"], ["pull", "-t --no-verify"]]) {
    const read = readGit(verb, text);
    assert.equal(hasOption(read.options, "no-verify"), true, `${verb} ${text}`);
    assert.equal(read.options[0].kind, "none", `${verb} ${text}`);
  }
});

test("a cluster that ends in a value option carries its value", () => {
  const plain = readGit("commit", '-am "fix(core): handle null"');
  assert.deepEqual(flatNames(plain), ["all", "message"]);
  assert.equal(plain.options[1].value, "fix(core): handle null");
  assert.equal(plain.options[1].data, true);
  assert.deepEqual(plain.operands, []);
  const flaglike = readGit("commit", "-am --no-verify");
  assert.equal(flaglike.options[1].value, "--no-verify");
  assert.equal(hasOption(flaglike.options, "no-verify"), false);
});

test("a flag behind a cluster stays a flag", () => {
  const double = readGit("commit", "-amm --no-verify");
  assert.equal(double.options[1].value, "m");
  assert.equal(hasOption(double.options, "no-verify"), true);
  const signed = readGit("commit", "-aSm --no-verify");
  assert.deepEqual(signed.options.slice(0, 2).map((option) => [option.letter, option.kind]), [["a", "none"], ["S", "optional"]]);
  assert.equal(signed.options[1].value, "m");
  assert.equal(hasOption(signed.options, "no-verify"), true);
  const merge = readGh("pr merge", "5 -bb --admin");
  assert.equal(merge.options[0].value, "b");
  assert.equal(hasOption(merge.options, "admin"), true);
  assert.deepEqual(merge.operands.map((word) => word.value), ["5"]);
});

test("the letters of a cluster before the value letter are flags of their own", () => {
  assert.equal(hasOption(readGit("commit", '-an "x"').options, "no-verify"), true);
  assert.equal(hasOption(readGit("commit", '-nm "x"').options, "no-verify"), true);
  assert.equal(hasOption(readGit("push", "-fu origin feature").options, "force"), true);
  assert.equal(hasOption(readGit("push", "-fu origin feature").options, "set-upstream"), true);
  assert.equal(hasOption(readGit("commit", "-mn").options, "no-verify"), false);
  assert.equal(readGit("rebase", "-im --no-verify").options.some((option) => option.names.includes("no-verify")), true);
});

test("a gh optional letter takes nothing and the letters after it are read", () => {
  const read = readGh("pr merge", "5 -dm");
  assert.deepEqual(read.options.map((option) => [option.letter, option.kind]), [["d", "none"], ["m", "none"]]);
  const draft = readGh("pr create", "-dt title");
  assert.deepEqual(draft.options.map((option) => option.names[0]), ["draft", "title"]);
  assert.equal(draft.options[1].value, "title");
});

test("an inline value is read from the same word and a long value from the next", () => {
  const long = readGit("commit", "--message=a --no-verify");
  assert.equal(long.options[0].inline, true);
  assert.equal(long.options[0].value, "a");
  assert.equal(hasOption(long.options, "no-verify"), true);
  const spaced = readGit("commit", "--message a --no-verify");
  assert.equal(spaced.options[0].inline, false);
  assert.equal(spaced.options[0].value, "a");
  assert.equal(readGit("commit", "-mfix --no-verify").options[0].value, "fix");
  const unknown = readGit("commit", "--made-up x");
  assert.deepEqual(unknown.options[0].names, []);
  assert.deepEqual(unknown.operands.map((word) => word.value), ["x"]);
});

test("an optional value is the rest of the cluster for git and never the next word", () => {
  const read = readGit("commit", "-S --no-verify");
  assert.equal(read.options[0].value, null);
  assert.equal(hasOption(read.options, "no-verify"), true);
  const lease = readGit("push", "--force-with-lease main");
  assert.equal(lease.options[0].value, null);
  assert.deepEqual(lease.operands.map((word) => word.value), ["main"]);
  assert.equal(readGit("push", "--force-with-lease=main:abc").options[0].value, "main:abc");
});

test("a double dash ends the options and a lone dash is an operand", () => {
  const read = readGit("commit", "-- --no-verify -");
  assert.equal(hasOption(read.options, "no-verify"), false);
  assert.deepEqual(read.operands.map((word) => word.value), ["--no-verify", "-"]);
  assert.equal(read.terminator, 0);
});

test("the value of a required option is consumed even when it looks like a flag", () => {
  const read = readGit("push", "--repo --force origin");
  assert.equal(hasOption(read.options, "force"), false);
  assert.deepEqual(valuesOf(read), ["--force"]);
  assert.equal(read.options[0].data, false);
});

test("a quoted flag is still a flag, because git sees the unquoted text", () => {
  assert.equal(hasOption(readGit("push", '"--force" origin').options, "force"), true);
  assert.equal(hasOption(readGit("push", "'--force-with-lease=x'").options, "force-with-lease"), true);
});

test("a message value is data unless it holds a substitution, a backtick or a parameter expansion", () => {
  for (const text of ['-m "a $(b)"', '-m "a `b`"', '-m "a ${X}"', "-m $(b)", "-m `b`", "-m ${X}"]) {
    assert.equal(readGit("commit", text).options[0].data, false, text);
  }
  for (const text of ['-m "release $V"', "-m $V", "-m a*", "-m {a,b}", "-m 'a; b'", '-m "fix; retry"', '--message="a (b)"', '-m"a (b)"']) {
    assert.equal(readGit("commit", text).options[0].data, true, text);
  }
});

test("a data value reports the span that the grouping scan blanks", () => {
  const text = 'git commit -m "fix; retry" --message="a (b)" -m"c d"';
  const words = wordsOf(text);
  const read = readOptions(words.slice(2), git.verbs.get("commit"), "git");
  const blank = (span) => text.slice(span.from, span.to);
  assert.deepEqual(dataSpans(read.options).map(blank), ['"fix; retry"', '"a (b)"', '"c d"']);
});

test("an option prefix of any length resolves to the options that it abbreviates", () => {
  const push = git.verbs.get("push");
  assert.deepEqual(resolveLong(push, "force-w", "git").names, ["force-with-lease"]);
  assert.deepEqual(resolveLong(push, "e", "git").names, ["exec"]);
  assert.deepEqual(resolveLong(push, "ex", "git").names, ["exec"]);
  assert.deepEqual(resolveLong(push, "de", "git").names, ["delete"]);
  assert.deepEqual(resolveLong(git.verbs.get("merge"), "ab", "git").names, ["abort"]);
  assert.deepEqual(resolveLong(git.verbs.get("branch"), "mo", "git").names, ["move"]);
  assert.deepEqual(resolveLong(git.verbs.get("commit"), "no-veri", "git").names, ["no-verify"]);
});

test("the full name of another option is not an abbreviation", () => {
  const commit = git.verbs.get("commit");
  const read = readGit("commit", "--all -m x");
  assert.deepEqual(read.options[0].names, ["all"]);
  assert.equal(read.options[0].exact, true);
  assert.equal(resolveLong(commit, "all", "git").names.includes("allow-empty"), false);
  assert.equal(resolveLong(commit, "allo", "git").names.includes("allow-empty"), true);
});

test("an ambiguous prefix names every option that it could abbreviate", () => {
  const result = resolveLong(git.verbs.get("push"), "f", "git");
  assert.equal(result.ambiguous, true);
  for (const name of ["force", "force-with-lease", "force-if-includes", "follow-tags"]) assert.equal(result.names.includes(name), true, name);
  assert.equal(result.option, null);
});

test("gh matches flag names exactly and git matches negations", () => {
  assert.deepEqual(resolveLong(gh.commands.get("pr merge"), "adm", "gh").names, []);
  assert.deepEqual(resolveLong(gh.commands.get("pr merge"), "admin", "gh").names, ["admin"]);
  assert.deepEqual(resolveLong(git.verbs.get("push"), "no-verbose", "git").names, ["no-verbose"]);
  assert.equal(optionsNamed(readGit("push", "--no-force").options, "no-force").length, 1);
});

test("odd inputs end without an error", () => {
  for (const text of ["", "-", "--", "---", "--=x", "-=", "-m", "--message", "-aS", "-S=", "--no-", "--n"]) {
    assert.doesNotThrow(() => readGit("commit", text), text);
    assert.doesNotThrow(() => readGh("pr merge", text), text);
    assert.doesNotThrow(() => readOptions(wordsOf(text), null, "git"), text);
  }
});
