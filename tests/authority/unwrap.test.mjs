import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_DEPTH, MAX_SCRIPT_BYTES, parseAliasListing, unwrap } from "../../plugins/calmer/skills/calmer/scripts/core/authority/unwrap.mjs";

const vias = (result) => result.units.map((unit) => unit.via);
const codes = (result) => result.unresolved.map((entry) => entry.code);
const last = (result) => result.units.at(-1);
const commandOf = (unit) => unit.call.segments[0].commands[0];
const files = (table) => (path) => table[path] ?? { kind: "missing" };

test("a chain of wrappers is unwrapped one level at a time and keeps the variables of env", () => {
  const result = unwrap("sudo -u root env FOO=1 git push origin main");
  assert.deepEqual(vias(result), ["call", "sudo", "env"]);
  assert.equal(last(result).text, "FOO=1 git push origin main");
  assert.equal(last(result).call.segments[0].vars[0].name, "FOO");
  assert.equal(commandOf(last(result)).verb, "push");
  assert.deepEqual(result.units.map((unit) => unit.depth), [0, 1, 2]);
  assert.deepEqual(last(result).wrapper, { name: "env", options: [] });
  assert.deepEqual(result.units[1].wrapper.options, ["-u"]);
});

test("every wrapper of the spec reaches the command that it runs", () => {
  const cases = [
    ["command git push", "command", "git push"],
    ["command -p git push", "command", "git push"],
    ["builtin cd ..", "builtin", "cd .."],
    ["exec -a x git push", "exec", "git push"],
    ["time -p git push", "time", "git push"],
    ["timeout 5 git push", "timeout", "git push"],
    ["timeout -s KILL -k 3 5 git push", "timeout", "git push"],
    ["timeout --signal=KILL 5 git push", "timeout", "git push"],
    ["nohup git push", "nohup", "git push"],
    ["nice -n 5 git push", "nice", "git push"],
    ["nice -10 git push", "nice", "git push"],
    ["sudo -n git push", "sudo", "git push"],
    ["sudo -u root -E git push", "sudo", "git push"],
    ["sudo --user=root git push", "sudo", "git push"],
    ["launchctl asuser 501 git push", "launchctl asuser", "git push"],
    ["xargs -n1 git push", "xargs", "git push"],
    ["xargs -I{} git push {}", "xargs", "git push {}"],
    ["xargs -0 -P 4 git push", "xargs", "git push"],
    ["env -i A=1 git push", "env", "A=1 git push"],
    ["env -u A -C /tmp git push", "env", "git push"],
  ];
  for (const [text, , inner] of cases) {
    const result = unwrap(text);
    assert.equal(last(result).text, inner, text);
    assert.equal(result.unresolved.length, 0, text);
  }
});

test("command -v only looks a name up and runs nothing", () => {
  assert.equal(unwrap("command -v git").units.length, 1);
  assert.equal(unwrap("launchctl list").units.length, 1);
});

test("env -S splits its string with the grammar of env and reaches the command that env runs", () => {
  for (const text of ["env -S 'git push --force'", "env --split-string='git push --force'", 'env -S"git push --force"', "env --split-string 'git push --force'"]) {
    const result = unwrap(text);
    assert.equal(last(result).via, "env", text);
    assert.equal(last(result).text, "git push --force", text);
  }
  assert.equal(last(unwrap("env -S 'git push' --force")).text, "git push --force");
  assert.equal(last(unwrap("env -S '-i FOO=1 git push'")).text, "FOO=1 git push");
  assert.equal(last(unwrap("env -S '-u X' -i git push")).text, "git push");
  assert.equal(last(unwrap("env -S 'env -S \"git push\"'")).text, "git push");
  assert.deepEqual(codes(unwrap("env -S '${A} push'")), ["variable-command"]);
  assert.deepEqual(codes(unwrap(`env ${"-S ".repeat(12)}'git push'`)), ["depth-exceeded"]);
});

test("sh -c, bash -c and eval judge their text as a call of its own", () => {
  assert.equal(last(unwrap("bash -c 'git push --force'")).text, "git push --force");
  assert.equal(last(unwrap('sh -c "git status; echo done"')).text, "git status; echo done");
  assert.equal(last(unwrap("zsh -lc 'a'")).text, "a");
  assert.equal(last(unwrap("bash --norc -c 'a'")).text, "a");
  assert.equal(last(unwrap('eval "git push"')).text, "git push");
  assert.equal(last(unwrap("eval git push --force")).text, "git push --force");
  assert.equal(last(unwrap("eval -- git push --force")).text, "git push --force");
  assert.equal(last(unwrap("eval -- 'git push'")).text, "git push");
  assert.equal(last(unwrap("command eval -- git push")).text, "git push");
  assert.equal(last(unwrap("eval -- -- git push")).text, "-- git push");
  assert.deepEqual(vias(unwrap("sudo bash -c 'a'")), ["call", "sudo", "bash -c"]);
});

test("eight levels of wrappers are read and the ninth is unresolved", () => {
  assert.equal(MAX_DEPTH, 8);
  const eight = unwrap(`${"sudo ".repeat(8)}git push`);
  assert.deepEqual(codes(eight), []);
  assert.equal(last(eight).depth, 8);
  const nine = unwrap(`${"sudo ".repeat(9)}git push`);
  assert.deepEqual(codes(nine), ["depth-exceeded"]);
  assert.equal(nine.units.length, 9);
  assert.deepEqual(codes(unwrap(`${"echo $(".repeat(9)}git push${")".repeat(9)}`)), ["depth-exceeded"]);
});

test("a process substitution is judged like a command substitution", () => {
  const sink = unwrap("cat a > >(tee ~/.calmer/config.json)");
  assert.deepEqual(vias(sink), ["call", ">("]);
  assert.equal(last(sink).text, "tee ~/.calmer/config.json");
  assert.deepEqual(vias(unwrap("diff <(sort a) <(sort b)")), ["call", "<(", "<("]);
  assert.equal(last(unwrap("wc -l <(ls)")).text, "ls");
});

test("command substitutions, backticks and nested expansions are read wherever they stand", () => {
  assert.equal(last(unwrap("echo $(git push)")).text, "git push");
  assert.equal(last(unwrap("echo `git push`")).text, "git push");
  assert.equal(last(unwrap('echo "$(git push)"')).text, "git push");
  assert.equal(last(unwrap("echo ${X:-$(git push)}")).text, "git push");
  assert.equal(last(unwrap("echo $(( $(git push) + 1 ))")).text, "git push");
  assert.equal(last(unwrap("X=$(git push) ls")).text, "git push");
  assert.equal(last(unwrap("ls > $(git push)")).text, "git push");
  assert.equal(unwrap("echo $((1 + 2))").units.length, 1);
  assert.deepEqual(vias(unwrap("echo $(a) `b`")), ["call", "$(", "`"]);
});

test("a heredoc body is unwrapped only for a shell or an interpreter that reads its stdin", () => {
  const shell = unwrap("bash <<EOF\ngit push --force\nEOF");
  assert.deepEqual(vias(shell), ["call", "bash stdin"]);
  assert.equal(last(shell).text, "git push --force");
  assert.equal(last(unwrap("sh -s <<EOF\ngit push --force\nEOF")).text, "git push --force");
  assert.equal(last(unwrap("sudo bash <<EOF\ngit push --force\nEOF")).text, "git push --force");
  assert.equal(last(unwrap("bash <<< 'git push --force'")).text, "git push --force");
  assert.equal(last(unwrap("bash <<-EOF\n\tgit push --force\n\tEOF")).text, "\tgit push --force");
  for (const text of ["cat <<EOF > notes.md\ngit branch -f x\nEOF", "git commit -F - <<EOF\nmessage git push\nEOF", "tee x <<EOF\ngit push\nEOF", "cat <<'EOF'\n$(git push)\nEOF", "git commit -F - <<< 'git push'"]) {
    assert.equal(unwrap(text).units.length, 1, text);
  }
  const node = unwrap("node - <<EOF\nrequire('x')\nEOF");
  assert.deepEqual([last(node).kind, last(node).via, last(node).call], ["interpreter-text", "node stdin", null]);
  assert.equal(last(unwrap("python3 - <<EOF\nimport os\nEOF")).kind, "interpreter-text");
  assert.equal(last(unwrap("python3 <<EOF\nimport os\nEOF")).kind, "interpreter-text");
});

test("interpreter text is carried as text and never parsed as a shell call", () => {
  for (const [text, via] of [["node -e 'x'", "node -e"], ["node --eval='x'", "node --eval"], ["node -p x", "node -p"], ["python3 -c 'x'", "python3 -c"], ["ruby -e 'x'", "ruby -e"], ["perl -e 'x'", "perl -e"], ["perl -E 'x'", "perl -E"]]) {
    const unit = last(unwrap(text));
    assert.deepEqual([unit.kind, unit.via, unit.text, unit.call], ["interpreter-text", via, "x", null], text);
  }
  const named = last(unwrap(`node -e 'require("child_process").execSync("git push --force")'`));
  assert.equal(named.text, 'require("child_process").execSync("git push --force")');
  for (const text of ["python -m pytest", "node --test tests/", "node ./x.js --eval", "node --import ./l.mjs -e 'x'"]) assert.notEqual(last(unwrap(text, { readScript: files({}) })).kind, "x", text);
  assert.equal(unwrap("python -m pytest").units.length, 1);
  assert.equal(last(unwrap("node --import ./l.mjs -e 'x'")).text, "x");
});

test("a stored git alias is resolved with the directories of the call", () => {
  const seen = [];
  const ports = { readGitAliases: (dirs) => (seen.push(dirs), "alias.ap apply\nalias.sh !echo hi\nalias.up pull --rebase") };
  const result = unwrap("git -C ../x ap /tmp/p", ports);
  assert.equal(last(result).text, "git -C ../x apply /tmp/p");
  assert.equal(last(result).via, "git alias");
  assert.deepEqual(seen, [["../x"]]);
  assert.equal(last(unwrap("git sh a", ports)).text, "echo hi a");
  assert.equal(last(unwrap("git sh a", ports)).via, "git alias !");
  assert.equal(last(unwrap("git AP x", ports)).text, "git apply x");
  assert.deepEqual(codes(unwrap("git frob", ports)), ["unknown-git-verb"]);
  assert.deepEqual(codes(unwrap("git ap x")), ["unresolved-alias"]);
  assert.deepEqual(codes(unwrap("git ap x", { readGitAliases: () => null })), ["unresolved-alias"]);
});

test("a known git verb or a built word never starts an alias lookup", () => {
  const seen = [];
  const ports = { readGitAliases: (dirs) => (seen.push(dirs), "") };
  for (const text of ["git status", "git push origin main", "git commit -m x", "git --version", "git help log", "git st$X", "git"]) unwrap(text, ports);
  assert.deepEqual(seen, []);
});

test("C89: a gh alias is judged as what it expands to and an extension verb asks", () => {
  const ports = { readGhAliases: () => "co: pr checkout\nm: pr merge\npv: pr view $1 --json number\nsh: '!echo hi && git push'\n" };
  assert.equal(last(unwrap("gh m 5", ports)).text, "gh pr merge 5");
  assert.equal(last(unwrap("gh pv 7", ports)).text, "gh pr view 7 --json number");
  assert.equal(last(unwrap("gh -R a/b m 5", ports)).text, "gh pr merge -R a/b 5");
  assert.deepEqual([last(unwrap("gh sh", ports)).via, last(unwrap("gh sh", ports)).text], ["gh alias !", "echo hi && git push"]);
  assert.deepEqual(codes(unwrap("gh some-extension run", ports)), ["gh-extension"]);
  assert.deepEqual(codes(unwrap("gh m 5")), ["unresolved-alias"]);
  let reads = 0;
  for (const text of ["gh pr merge 5", "gh pr ls", "gh api x", "gh pr frobnicate", "gh me$@rge 5"]) unwrap(text, { readGhAliases: () => (reads += 1, "") });
  assert.equal(reads, 0);
});

test("the alias listing is read in the formats of git config and gh alias list", () => {
  assert.deepEqual([...parseAliasListing("alias.ap apply\nalias.Up pull --rebase\nnoise", "git")], [["ap", "apply"], ["up", "pull --rebase"]]);
  assert.deepEqual([...parseAliasListing("m: pr merge\nsh: '!echo ''hi'''\n", "gh")], [["m", "pr merge"], ["sh", "!echo 'hi'"]]);
});

test("a variable as the command word asks and a variable elsewhere does not", () => {
  for (const text of ["$X pr merge 5", '"$X" push', "${CMD} status", "sudo $X", "bash -c '$X push'", "echo $(\"$X\" push)"]) assert.equal(codes(unwrap(text)).includes("variable-command"), true, text);
  for (const text of ["X=1 ls", "echo $X", "git status $D", "env A=$B ls"]) assert.equal(codes(unwrap(text)).includes("variable-command"), false, text);
});

test("a script operand is read only when it is one regular file", () => {
  const readScript = files({ "./run.sh": { kind: "file", text: "gh pr merge 5" }, "t.js": { kind: "file", text: "x" } });
  const shell = last(unwrap("bash ./run.sh", { readScript }));
  assert.deepEqual([shell.kind, shell.flavor, shell.source, shell.text], ["script-text", "shell", "./run.sh", "gh pr merge 5"]);
  assert.equal(commandOf(shell).canonical, "pr merge");
  const interpreter = last(unwrap("node t.js", { readScript }));
  assert.deepEqual([interpreter.kind, interpreter.flavor, interpreter.call], ["script-text", "interpreter", null]);
  assert.equal(last(unwrap("zsh ./run.sh", { readScript })).kind, "script-text");
  assert.equal(last(unwrap("sudo bash ./run.sh", { readScript })).kind, "script-text");
});

test("what is not one regular file is not read and the unreadable ones are unresolved", () => {
  let reads = 0;
  const ports = { readScript: () => (reads += 1, { kind: "file", text: "git push --force" }) };
  for (const text of ["node --test tests/", "node .", "node ./*.js", "npm test", "python3 -m unittest", "bash -c 'a'", "node /p/scripts/calmer.mjs pr round 5", "make test"]) {
    const result = unwrap(text, ports);
    assert.deepEqual(codes(result), [], text);
  }
  assert.equal(reads, 0);
  for (const kind of ["directory", "fifo", "missing", "unreadable"]) assert.deepEqual(codes(unwrap("bash ./x", { readScript: () => ({ kind }) })), ["unresolved-carrier"], kind);
  assert.deepEqual(codes(unwrap("bash ./x", { readScript: () => ({ kind: "file", text: "x".repeat(MAX_SCRIPT_BYTES + 1) }) })), ["unresolved-carrier"]);
  assert.deepEqual(codes(unwrap("bash ./x", { readScript: () => ({ kind: "file", text: "x".repeat(MAX_SCRIPT_BYTES) }) })), []);
  assert.deepEqual(codes(unwrap("bash ./x")), ["unresolved-carrier"]);
  assert.deepEqual(codes(unwrap("bash $S", ports)), ["unresolved-carrier"]);
  assert.deepEqual(codes(unwrap('node "$S"', ports)), ["unresolved-carrier"]);
  assert.deepEqual([...new Set(codes(unwrap("node {a,b}.js", { readScript: () => ({ kind: "missing" }) })))], ["unresolved-carrier"]);
  assert.equal(reads, 0);
});

test("the script reader gets the path and the working directory of the ports", () => {
  const seen = [];
  unwrap("bash ./a.sh", { cwd: "/w", readScript: (path, cwd) => (seen.push([path, cwd]), { kind: "missing" }) });
  assert.deepEqual(seen, [["./a.sh", "/w"]]);
});

test("a call that cannot be parsed is reported with the fact that it is conditional", () => {
  const result = unwrap("gh pr merge 5 'abc");
  assert.deepEqual(result.unresolved.map((entry) => [entry.code, entry.conditional]), [["unparsable", true]]);
  assert.deepEqual(codes(unwrap("ls && git status")), []);
  assert.deepEqual(codes(unwrap("echo $(git push")), ["unparsable"]);
});

test("odd inputs end without an error", () => {
  for (const text of ["", " ", "$(", "`", "<(", ">(", "bash -c", "env -S", "env --split-string", "sudo", "xargs", "eval", "launchctl asuser", "timeout", "'", '"', "$'", "${", "(((", "\\", "node -e", "python -c", "bash <<", "bash <<EOF", "git -C", "gh", "gh alias", "git config", "<<<", "a | | b", "time"]) {
    assert.doesNotThrow(() => unwrap(text, { readGitAliases: () => "", readGhAliases: () => "" }), text);
  }
});

test("find runs the command of each -exec, -execdir, -ok and -okdir clause", () => {
  const innerOf = (text) => unwrap(text).units.filter((unit) => unit.via === "find -exec").map((unit) => unit.text);
  assert.deepEqual(innerOf("find . -maxdepth 0 -exec git push origin HEAD:x \\;"), ["git push origin HEAD:x"]);
  assert.deepEqual(innerOf("find . -execdir git push origin x ';'"), ["git push origin x"]);
  assert.deepEqual(innerOf("find . -ok git push origin x \\;"), ["git push origin x"]);
  assert.deepEqual(innerOf("find . -okdir git push origin x \\;"), ["git push origin x"]);
  assert.deepEqual(innerOf("find . -exec git status \\; -exec git push origin x \\;"), ["git status", "git push origin x"]);
  assert.deepEqual(innerOf("find . -exec git push origin {} +"), ["git push origin {}"]);
  assert.deepEqual(innerOf("find . -name '*.js' -print"), []);
  assert.deepEqual(innerOf("find . -exec"), []);
});
