import assert from "node:assert/strict";
import { mkdirSync, realpathSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { tmpDir } from "../seams/lib/tmp.mjs";
import { allOf, outcomeOf, outcomes, rulesOf } from "./protected-verdict-lib.mjs";

test("writers and runners ask on a protected word while readers pass", () => {
  const asked = ["ed ~/.zshrc", "curl -o ~/.calmer/config.json http://x", "source ~/.zshrc", ". ~/.zshrc", "rg x ~/.calmer/config.json", "./jq ~/.calmer/config.json", "/tmp/cat ~/.calmer/config.json"];
  assert.deepEqual(outcomes(asked), allOf(asked, "ask"));
  for (const text of asked) assert.ok(rulesOf(text).includes("protected-any-verb:ask"), text);
  const passed = ["cat ~/.calmer/config.json", "grep x ~/.zshrc", "jq . ~/.calmer/config.json", "head -n 3 ~/.gitconfig", "stat ~/.zshrc", "wc -l ~/.zshrc", "diff ~/.zshrc ~/.zshenv", "echo ~/.zshrc", "calmer config get x"];
  assert.deepEqual(outcomes(passed), allOf(passed, "pass"));
});

test("the any-verb half asks on an ancestor of the home and that is its stated price", () => {
  for (const text of ["find ~ -name x", "du -sh ~", "tar -x -C ~ -f a.tar"]) assert.deepEqual(rulesOf(text), ["protected-any-verb:ask"], text);
  assert.equal(outcomeOf("ls ~"), "pass");
});

test("a wrapper is unwrapped first so a bare reader behind it passes and a writer behind it asks", () => {
  const readers = ["env cat ~/.zshrc", "time cat ~/.zshrc", "nice -n 5 cat ~/.zshrc", "command cat ~/.zshrc", "eval cat ~/.zshrc", "env -i cat ~/.zshrc"];
  assert.deepEqual(outcomes(readers), allOf(readers, "pass"));
  const writers = ["env ed ~/.zshrc", "time ed ~/.zshrc", "nice ed ~/.zshrc", "command ed ~/.zshrc", "eval ed ~/.zshrc", "sudo ed ~/.zshrc"];
  assert.deepEqual(outcomes(writers), allOf(writers, "ask"));
});

test("the value of a leading assignment word goes through the resolver and a reader excuses it", () => {
  assert.equal(outcomeOf("FOO=~/.zshrc ls"), "pass");
  assert.equal(outcomeOf("FOO=~/.zshrc make"), "ask");
  assert.equal(outcomeOf("FOO=bar make"), "pass");
});

test("a stuck option value and a joined value are words of their own", () => {
  const asked = ["unzip -od$HOME a.zip", "tar -x --directory=$HOME -f a.tar", 'docker run --rm -v "$HOME:/h" alpine true', "make install DESTDIR=$HOME", "docker run -v ~:/h alpine true", "tar -C~/.calmer/repos -xf a.tar"];
  assert.deepEqual(outcomes(asked), allOf(asked, "ask"));
  assert.equal(outcomeOf("docker run -v $PWD/src:/app alpine true"), "pass");
  assert.equal(outcomeOf("tar -C~/.calmer -xf a.tar"), "deny");
});

test("brace expansion in a word is matched as a pattern and is not a grouping form", () => {
  assert.deepEqual(rulesOf("tar -C ~/.calm{e,x}r -xf a.tar"), ["sentinel-home-write:deny", "protected-any-verb:ask"]);
  assert.equal(outcomeOf("cat ~/.calm{e,x}r/config.json"), "pass");
  assert.ok(!rulesOf("tar -C ~/.calm{e,x}r -xf a.tar").includes("protected-grouped:ask"));
  assert.equal(outcomeOf("rm -rf ~/.calm{e,x}r"), "deny");
});

test("the command line of a heredoc is judged and its body is data", () => {
  assert.equal(outcomeOf("ed ~/.zshrc <<EOF\na\nEOF"), "ask");
  assert.equal(outcomeOf("cat <<EOF\n~/.zshrc\nEOF"), "pass");
  assert.equal(outcomeOf("git commit -F - <<EOF\n~/.zshrc\nEOF"), "pass");
  assert.equal(outcomeOf("ed x.txt <<EOF\nw ~/.zshrc\nEOF"), "pass");
  assert.equal(outcomeOf('git commit -m "see ~/.zshrc"'), "pass");
});

test("a relative word is read against the session folder", () => {
  assert.equal(outcomeOf("tar -xf /tmp/a.tar config.json", { cwd: "/h/.calmer" }), "ask");
  assert.equal(outcomeOf("tar -xf /tmp/a.tar config.json", { cwd: "/h/work/repo" }), "pass");
  assert.equal(outcomeOf("tee ../../.zshrc", { cwd: "/h/work/repo" }), "ask");
});

test("a symlink alias to the home and a file not yet created cannot hide a target", (t) => {
  const root = tmpDir(t);
  const account = join(root, "acct");
  const cwd = join(root, "work");
  mkdirSync(join(account, ".calmer"), { recursive: true });
  mkdirSync(cwd, { recursive: true });
  symlinkSync(account, join(cwd, "h"));
  const facts = { account, calmerHome: join(account, ".calmer"), realpath: realpathSync.native, gitDirs: [] };
  assert.equal(outcomeOf("curl --create-dirs -o h/.calmer/repos/github.com/o/r/config.json http://x", { cwd, facts }), "ask");
  assert.equal(outcomeOf("curl -o h/notes.txt http://x", { cwd, facts }), "pass");
  assert.equal(outcomeOf("rm -rf h/.calmer", { cwd, facts }), "deny");
});

test("a pattern that matches the home root is denied and a pattern in a project passes", () => {
  assert.equal(outcomeOf("unzip -o x.zip -d ~/.calm[e]r"), "deny");
  assert.equal(outcomeOf("rm src/*.js"), "pass");
  assert.equal(outcomeOf("unzip -o x.zip -d '~/.calm[e]r'"), "pass");
});

test("a protected client file asks for a writer and passes for a reader", () => {
  const files = ["~/.claude/settings.json", "~/.codex/config.toml", "~/.omp/agent/config.yml", "~/.gitconfig", "~/.zshrc", "~/.config/fish/conf.d/a.fish", "~/.config/gh/config.yml"];
  for (const file of files) {
    assert.equal(outcomeOf(`tee ${file}`), "ask", file);
    assert.equal(outcomeOf(`cat ${file}`), "pass", file);
  }
  assert.equal(outcomeOf("tee ~/.claude/history.jsonl"), "pass");
  assert.equal(outcomeOf("tee /h/work/repo/.claude/settings.local.json"), "ask");
  assert.equal(outcomeOf("tee /h/work/repo/.circleci/config.yml"), "pass");
});
