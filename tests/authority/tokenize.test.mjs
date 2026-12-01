import assert from "node:assert/strict";
import { test } from "node:test";
import { hasOption } from "../../plugins/calmer/skills/calmer/scripts/core/authority/options.mjs";
import { holdsSegment, oneSimpleCommand, tokenize } from "../../plugins/calmer/skills/calmer/scripts/core/authority/tokenize.mjs";

const only = (text) => tokenize(text).segments[0].commands[0];
const flagged = (command, name) => hasOption(command.options, name);
const SEGMENT_TEST = { rows: [/\bgit\s+push\b/, /\bgit\s+commit\b/, /\bgh\s+pr\s+merge\b/, /\bcalmer\s+cleanup\b/], words: ["push", "merge"] };
const verdict = (text) => oneSimpleCommand(tokenize(text), SEGMENT_TEST);

test("a message value that names a locked form is data, and the message --no-verify is a message", () => {
  assert.equal(flagged(only('gh pr comment 5 -b "ran git push --force"'), "force"), false);
  assert.equal(flagged(only("git commit -m --no-verify"), "no-verify"), false);
  for (const text of ["git rebase -m --no-verify", "git am -m --no-verify", "git pull -t --no-verify"]) assert.equal(flagged(only(text), "no-verify"), true, text);
});

test("a cluster ends in its value option and a flag behind it stays a flag", () => {
  assert.equal(only('git commit -am "fix(core): handle null"').options[1].value, "fix(core): handle null");
  assert.equal(only("git commit -am --no-verify").options[1].value, "--no-verify");
  for (const text of ["git commit -amm --no-verify", "git commit -aSm --no-verify", "git commit -an x", "git commit -nm x"]) assert.equal(flagged(only(text), "no-verify"), true, text);
  assert.equal(flagged(only("gh pr merge 5 -bb --admin"), "admin"), true);
  assert.equal(flagged(only("git push -fu origin feature"), "force"), true);
});

test("option prefixes of any length match the option that they abbreviate", () => {
  const names = (text) => only(text).options.flatMap((option) => (option.known ? option.names : []));
  assert.deepEqual(names("git push --force-w origin main"), ["force-with-lease"]);
  assert.deepEqual(names("git commit --no-veri -m x").slice(0, 1), ["no-verify"]);
  for (const [text, expected] of [["git push --de", "delete"], ["git push --e", "exec"], ["git push --ex", "exec"], ["git merge --ab", "abort"], ["git branch --mo", "move"]]) assert.deepEqual(names(text), [expected], text);
  assert.equal(only("git push --force-w=x").options[0].exact, false);
  assert.deepEqual(names("git commit --all -m x"), ["all", "message"]);
});

test("a chain with a locked segment is denied before it runs, and each grouping form is found", () => {
  assert.equal(verdict("git add . && git commit -m x && git push origin feature").deny, true);
  for (const text of ["git push origin feature; ls", "ls | git push origin feature", "( git push origin feature )", "{ git push origin feature; }", "$(git push origin feature)", "git push origin feature &", "git push origin feature || true", "git push origin feature\nls", "git push \\\norigin feature", "`git push origin feature`", "if git push; then echo; fi", "for x in a; do git push; done", "case x in x) git push;; esac"]) {
    assert.equal(verdict(text).deny, true, text);
  }
  assert.equal(verdict("ls && git status").deny, false);
  assert.equal(verdict("git push origin feature").deny, false);
  assert.equal(verdict("git push origin feature\n").deny, false);
  assert.equal(verdict("git push origin feature 2>&1").deny, false);
});

test("a brace expansion inside a word is not a grouping form and only a command group is", () => {
  for (const text of ["git push origin feature-{a,b}", "git push origin {a,b}", "git push origin x{1..3}y", "git push origin ~/.calm{e,x}r", "git push origin a}b", "git push origin ${X}"]) {
    assert.equal(verdict(text).deny, text.includes("${") ? true : false, text);
  }
  assert.deepEqual(tokenize("git push origin {a,b}").forms, []);
  assert.deepEqual(tokenize("git push origin ${X}").forms, ["${"]);
  for (const text of ["{ git push origin feature; }", "{ git push origin feature\n}", "ls; { git push origin feature; }", "git push origin feature; }", "git push origin {", "( { git push origin feature; } )"]) {
    assert.equal(verdict(text).deny, true, text);
  }
  assert.deepEqual(tokenize("{ ls; }").forms.sort(), [";", "{", "}"]);
});

test("an ordinary commit message is one simple command and a live substitution in it groups the call", () => {
  for (const text of ['git commit -m "fix; retry"', 'git commit -am "fix(core): handle null"', 'git commit -m "release $V"', "git commit -m 'a `b` $(c) ${d}'", 'git commit -m "line one\nand a second quoted line"', "git commit -F msg.txt", 'git commit -sm "fix; retry"', "git commit -m 'a\nb'"]) {
    assert.equal(verdict(text).grouped, false, text);
  }
  for (const text of ['git commit -m "a $(b)"', "git commit -m \"$(cat <<'EOF'\nfix: don't\nEOF\n)\"", "git commit -F - <<EOF\nmessage\nEOF"]) assert.equal(verdict(text).deny, true, text);
});

test("the segment test reads a row pattern or a fallback word anywhere in the call text", () => {
  assert.equal(holdsSegment("cat x | git push origin feature", { words: ["push"] }), true);
  assert.equal(holdsSegment("git status", SEGMENT_TEST), false);
  assert.equal(holdsSegment("echo pushing", { words: ["push"] }), false);
  assert.equal(holdsSegment("x", { rows: [/x/g] }), true);
  assert.equal(holdsSegment("x", { rows: [/x/g] }), true);
});

test("the global options of git are a closed list and the verb is the first word after them", () => {
  const dir = only("git -C ../x push origin main");
  assert.deepEqual([dir.verb, dir.global.dirs.map((word) => word.value), dir.global.other], ["push", ["../x"], []]);
  assert.equal(only("git --no-pager -P --no-optional-locks log").verb, "log");
  assert.deepEqual(only("git -c core.hooksPath=/dev/null commit").global.other.map((word) => word.value), ["-c"]);
  for (const text of ["git --git-dir=../x/.git push", "git --work-tree=../x push", "git --namespace=n push", "git --exec-path=/x status"]) assert.equal(only(text).global.other.length, 1, text);
  assert.equal(only("git --version").verb, "version");
  assert.equal(only("git --help").verb, "help");
});

test("an unknown first word keeps candidate readings of its remaining tokens", () => {
  const found = tokenize("./g push --force origin main").segments[0].commands;
  assert.deepEqual(found.map((command) => [command.tool, command.speculative]), [["git", true], ["gh", true], ["calmer", true]]);
  assert.equal(flagged(found[0], "force"), true);
  const config = tokenize("/tmp/g -c core.hooksPath=/dev/null commit -m x").segments[0].commands[0];
  assert.equal(config.global.other.length, 1);
  assert.equal(tokenize("./gh pr merge 5").segments[0].commands[0].canonical, "pr merge");
  assert.deepEqual(tokenize("echo").segments[0].commands, []);
  assert.deepEqual(tokenize("bash -c 'x'").segments[0].commands, []);
});

test("a variable command word is flagged and a variable operand is not", () => {
  for (const text of ["$X pr merge 5", "${CMD} status", '"$X" push', "$X", "$(echo git) push", "./g* push"]) assert.equal(tokenize(text).segments[0].variableCommand, true, text);
  for (const text of ["X=1 ls", "echo $X", "git status $D", "[ -f x ]", "{ ls; }"]) assert.equal(tokenize(text).segments.every((segment) => segment.variableCommand === false), true, text);
});

test("a word that the shell builds is unreadable and a double-quoted variable is reported on its own", () => {
  assert.equal(only("gh pr me$@rge 5").unknownVerb.value, "me$@rge");
  assert.equal(only("gh pr me$@rge 5").unknownVerb.unreadable, true);
  assert.deepEqual(only("git push -$@f origin feature").unreadable.map((word) => word.value), ["-$@f"]);
  assert.deepEqual(only("git push origin feat*").unreadable.map((word) => word.value), ["feat*"]);
  assert.deepEqual(only("git status $HOME").unreadable.map((word) => word.value), ["$HOME"]);
  assert.deepEqual(only("git log --format=%h").unreadable, []);
  assert.deepEqual(only('gh pr review 5 "$F"').quotedVariables.map((word) => word.raw), ['"$F"']);
  assert.equal(only('gh pr "$M" 5').verbUnreadable, true);
  assert.deepEqual(only('git commit -m "release $V"').quotedVariables, []);
  assert.deepEqual(only("git commit -m \"a $(b)\"").unreadable.map((word) => word.raw), ['"a $(b)"']);
});

test("gh reads the repository from -R anywhere, resolves its aliases and finds a verb that it does not know", () => {
  for (const text of ["gh -Ra/b pr merge 5", "gh pr merge -R a/b 5", "gh pr -R a/b merge 5", "gh pr merge 5 --repo=a/b"]) {
    const command = only(text);
    assert.deepEqual([command.canonical, command.repo, command.operands.map((word) => word.value)], ["pr merge", "a/b", ["5"]], text);
  }
  assert.equal(only("gh pr ls").canonical, "pr list");
  assert.equal(only("gh some-extension run").topLevelUnknown, true);
  assert.equal(only("gh m 5").unknownVerb.value, "m");
  assert.equal(tokenize("GH_REPO=a/b gh pr merge 5").segments[0].vars[0].name, "GH_REPO");
});

test("a calmer call is read by its binary name and through node with its script", () => {
  const direct = only("calmer cleanup --apply x");
  assert.deepEqual([direct.path, direct.apply.value], [["cleanup"], "x"]);
  const viaNode = only("node --import ./loader.mjs /p/scripts/calmer.mjs pr round 5 --apply abc --cwd /tmp --json");
  assert.deepEqual([viaNode.via, viaNode.path, viaNode.apply.value, viaNode.global.cwd.value, viaNode.global.json], ["node", ["pr", "round"], "abc", "/tmp", true]);
  assert.deepEqual(tokenize("node x.js").segments[0].commands, []);
});

test("git config is read in its legacy and subcommand forms with the key in lowercase", () => {
  const form = (text) => only(text).config;
  assert.deepEqual([form("git config --rename-section x core").action, form("git config --rename-section x core").sections], ["rename-section", ["x", "core"]]);
  assert.deepEqual([form("git config set --global core.hooksPath x").action, form("git config set --global core.hooksPath x").key], ["set", "core.hookspath"]);
  assert.deepEqual([form("git config core.hooksPath /tmp --global").action, form("git config core.hooksPath /tmp --global").key, form("git config core.hooksPath /tmp --global").value.value], ["set", "core.hookspath", "/tmp"]);
  assert.equal(form("git config -f ../x/cfg Remote.Origin.URL y").key, "remote.Origin.url");
  assert.equal(form("git config get core.hooksPath").action, "get");
  assert.equal(form("git config list").action, "list");
  assert.deepEqual(form("git config rename-section x y").sections, ["x", "y"]);
  assert.deepEqual([form("git config --remove-section x").action, form("git config remove-section x").sections], ["remove-section", ["x"]]);
  assert.equal(form("git config --unset core.hooksPath").action, "unset");
  for (const text of ["git config edit", "git config --edit", "git config -e"]) assert.equal(form(text).action, "edit", text);
  assert.equal(form("git config set --append include.path x").key, "include.path");
  assert.equal(form("git config --add Include.Path x").key, "include.path");
});
