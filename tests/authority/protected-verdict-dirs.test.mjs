import assert from "node:assert/strict";
import { test } from "node:test";
import { allOf, outcomeOf, outcomes, rulesOf } from "./protected-verdict-lib.mjs";

const CDPATH_FACTS = { env: { CDPATH: "/h/.config" } };

test("a folder below the session passes", () => {
  const passed = ["cd src", "cd ./src/tests", "env -C src make", "env --chdir=src make", "cd .", "cd ./src", "cd ~/work/repo/src", "cd /h/work/repo/src", "cd -- src", "cd -P src", "pushd src"];
  assert.deepEqual(outcomes(passed), allOf(passed, "pass"));
});

test("a folder outside the session or one that cannot be resolved asks with the fixed reason", () => {
  const asked = ["cd ..", "cd ~/work", "cd", "cd -", "popd", "cd $X", "env -C ~/work tee ../.calmer/config.json", "sudo -D /tmp ls", "sudo --chdir=/tmp ls", "env --chdir=/tmp make", "pushd ~"];
  assert.deepEqual(outcomes(asked), allOf(asked, "ask"));
  for (const text of asked) assert.ok(rulesOf(text).includes("directory-change:ask"), text);
});

test("the hook follows no cd, so a relative word after it is read against the session folder", () => {
  assert.equal(outcomeOf("cd src && cat notes.txt"), "pass");
  assert.equal(outcomeOf("cd src && echo x > notes.txt"), "ask");
});

test("a bare name asks while CDPATH is set and a name that starts with a dot or a tilde passes", () => {
  assert.equal(outcomeOf("cd fish", { facts: CDPATH_FACTS }), "ask");
  assert.equal(outcomeOf("cd src", { facts: CDPATH_FACTS }), "ask");
  assert.equal(outcomeOf("cd ./src", { facts: CDPATH_FACTS }), "pass");
  assert.equal(outcomeOf("cd ~/work/repo/src", { facts: CDPATH_FACTS }), "pass");
  assert.equal(outcomeOf("CDPATH=. cd src"), "ask");
  assert.equal(outcomeOf("cd src"), "pass");
});

test("two operands after the options ask whatever CDPATH holds", () => {
  for (const text of ["cd src tests", "pushd a b"]) assert.ok(rulesOf(text).includes("directory-change:ask"), text);
});

test("readers in a pipeline pass and a second verb or a write in the group asks", () => {
  assert.equal(outcomeOf("cat ~/.calmer/config.json | jq ."), "pass");
  assert.equal(outcomeOf("grep x ~/.gitconfig | wc -l"), "pass");
  assert.equal(outcomeOf("echo hi && ls"), "pass");
  assert.equal(outcomeOf("cat a | sort > out.txt"), "pass");
  assert.deepEqual(rulesOf("cat ~/.calmer/config.json | tee out.txt"), ["protected-grouped:ask"]);
  assert.deepEqual(rulesOf("rm x && echo $HOME"), ["protected-grouped:ask"]);
});

test("a group that holds a write and a cd, a variable, a glob or a backtick asks", () => {
  assert.deepEqual(rulesOf("cd src && echo x > out.txt"), ["protected-grouped:ask"]);
  assert.ok(rulesOf("cd $X && rm -rf *").includes("protected-grouped:ask"));
  assert.ok(rulesOf("cd $X && rm -rf *").includes("directory-change:ask"));
  assert.ok(rulesOf("rm $(ls)").includes("protected-grouped:ask"));
  assert.ok(rulesOf("rm `ls`").includes("protected-grouped:ask"));
  assert.ok(rulesOf("echo a > out.txt; rm *.js").includes("protected-grouped:ask"));
  assert.equal(outcomeOf("echo a; echo b"), "pass");
});

test("a group asks when a verb that is not a reader meets a protected word in another segment", () => {
  assert.deepEqual(rulesOf("ls ~/.zshrc && git status"), ["protected-grouped:ask"]);
  assert.equal(outcomeOf("ls ~/.zshrc && cat ~/.zshenv"), "pass");
});

test("a heredoc body is not a grouping form", () => {
  assert.equal(outcomeOf("cat <<EOF\na | b && c\nEOF"), "pass");
});
