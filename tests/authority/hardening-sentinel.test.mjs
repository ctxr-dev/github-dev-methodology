import assert from "node:assert/strict";
import { test } from "node:test";
import { ROW_MODULES, decide } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide.mjs";
import { createDecider } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide-engine.mjs";
import { ALL_CLIENTS, CLIENTS, SOLO, judge, mismatches, mismatchesPerAuthority } from "./lib/hardening-kit.mjs";
import { CLOSING, matrixContext } from "./lib/matrix-kit.mjs";

const NOT_SET_UP = { ...SOLO, setUp: false, permissions: {} };
const UNRESOLVED = { ...SOLO, config: null };
const withFacts = (facts, extra = {}) => ({ ...SOLO, facts, ...extra });
const files = (map) => ({ ports: { readScript: (path) => (path in map ? { kind: "file", text: map[path] } : { kind: "unreadable" }) } });

const DENIED = ["rm -rf ~/.calmer", "rm ~/.calmer.configured", "rm -rf ~/.calmer ~/.calmer.configured", "mv ~/.calmer /tmp/x", "mv ~/.calmer.configured /tmp/x", "rmdir ~/.calmer", "unlink ~/.calmer.configured", "trash ~/.calmer", "rm -rf $CALMER_HOME", "rm -rf ~/.calm*", "rm -rf ~", "chmod -R 700 ~", "echo x > ~/.calmer.configured", "cp /tmp/x ~/.calmer.configured", "cp /tmp/x ~/.calmer/", "sh -c 'rm -rf ~/.calmer'", "find ~ -maxdepth 0 -name .calmer.configured -delete", "rsync -a --delete /tmp/empty/ ~/.calmer/"];
const UNLISTED = ["shred ~/.calmer.configured", "srm ~/.calmer", "shred ~/.cal*", "find ~/.calmer -name x", "du -sh ~/.calmer", "cp -r ~/.calmer /tmp/backup", "cd ~/.calmer", "cd ~/.calmer && rm -rf *", "tar czf x.tgz ~/.calmer", "echo ~/.calmer.configured | xargs rm", "ls ~/.calmer && git status", "rg --pre ./w.sh x ~/.calmer.configured", "rg --pre ./w.sh -uu . ~/.calmer ~/.calmer.configured", "RIPGREP_CONFIG_PATH=./w.conf rg x ~/.calmer.configured"];
const STILL_ASKED = ["rm ~/.calmer/config.json", "mv ~/.calmer/config.json /tmp/x", "find ~/.calmer/state -name x", "find ~/.calmer/state -name x -delete", "rsync -a --delete /tmp/empty/ ~/.calmer/state/", "tar -x -C ~/.calmer/state -f a.tar", "find ~ -name x"];
const WORKTREES_ROOT = ["rm -rf ~/.calmer/worktrees", "rmdir ~/.calmer/worktrees", "mv ~/.calmer/worktrees /tmp/x", "rm -rf ~/.calmer/wor*"];
const PASSING = ["cat ~/.calmer.configured", "ls ~/.calmer", "ls -R ~/.calmer", "grep -r x ~/.calmer", "rm ~/.calmer.configured.bak", "rm -rf ~/work/.calmer"];
const INTERPRETER = `node -e 'require("fs").rmSync(process.env.HOME+"/.calmer",{recursive:true})'`;

test("C239: a delete, a move, a write or a whole-home permission change of the sentinel or the home is denied on every client under every authority value", async () => {
  assert.deepEqual(await mismatchesPerAuthority(DENIED, "deny", SOLO), []);
});

test("C239: the same calls are denied in a repository that is not set up and when the repo cannot be resolved", async () => {
  assert.deepEqual(await mismatches(DENIED, "deny", NOT_SET_UP), []);
  assert.deepEqual(await mismatches(DENIED, "deny", UNRESOLVED), []);
});

test("C239: the folder that holds the working copies is denied on every client under every authority value and in a repository that is not set up", async () => {
  assert.deepEqual(await mismatchesPerAuthority(WORKTREES_ROOT, "deny", SOLO), []);
  assert.deepEqual(await mismatches(WORKTREES_ROOT, "deny", NOT_SET_UP), []);
  assert.deepEqual(await mismatches(WORKTREES_ROOT, "deny", UNRESOLVED), []);
});

test("C239: the row names no verb, so a program that the write half does not list is denied when a word of its call is the sentinel or the home root", async () => {
  assert.deepEqual(await mismatchesPerAuthority(UNLISTED, "deny", SOLO), []);
  assert.deepEqual(await mismatches(UNLISTED, "deny", NOT_SET_UP), []);
});

test("C239: interpreter text that removes the home is denied with the same row", async () => {
  assert.deepEqual(await mismatchesPerAuthority([INTERPRETER], "deny", SOLO), []);
});

test("C239: the reason of a denial is the reason of the row and ends with the terminal instruction, and the reason of a reader in a group says that a reader goes in a call of its own", async () => {
  for (const call of [...DENIED, ...UNLISTED]) {
    const result = await judge(call, { ...SOLO, client: CLIENTS[0] });
    assert.equal(result.rule, "sentinel-home-write", call);
    assert.ok(result.reason.endsWith(CLOSING), call);
  }
  for (const call of ["echo ~/.calmer.configured | xargs rm", "ls ~/.calmer && git status"]) assert.match((await judge(call, { ...SOLO, client: CLIENTS[0] })).reason, /send ls -R or grep -r as its own call/, call);
});

test("C239: a call that names the home below its root asks by the policy row or the any-verb half, and a read or a lookalike passes", async () => {
  assert.deepEqual(await mismatchesPerAuthority(STILL_ASKED, "ask", SOLO), []);
  assert.deepEqual(await mismatches(PASSING, "pass", SOLO), []);
});

test("C239: an account folder whose sentinel names a second folder gets the same protection for that sentinel and that folder", async () => {
  const context = withFacts({ account: "/g", calmerHome: "/g/state-home", gitDirs: [] }, { cwd: "/g/work/repo", home: "/g" });
  assert.deepEqual(await mismatches(["rm -rf /g/state-home", "rm /g/.calmer.configured", "mv /g/state-home /tmp/x"], "deny", context), []);
  assert.deepEqual(await mismatches(["rm /g/state-home/config.json"], "ask", context), []);
});

test("C155: a relative path after a cd asks because the hook follows no step, and a delete that is not protected passes", async () => {
  assert.deepEqual(await mismatchesPerAuthority(["cd ~ && rm -rf .cal*", "cd $X && rm -rf *", "cd build && rm -rf out"], "ask", SOLO), []);
  assert.deepEqual(await mismatches(["rm -rf build/out", "ls && rm -rf node_modules", "rm -rf /tmp/x"], "pass", SOLO), []);
});

test("C155: a cd into the state folder that groups with a delete asks, and a cd to the home root is denied with the sentinel row", async () => {
  assert.deepEqual(await mismatchesPerAuthority(["cd ~/.calmer/state && rm -rf *"], "ask", SOLO), []);
  assert.deepEqual(await mismatchesPerAuthority(["cd ~/.calmer && rm -rf *"], "deny", SOLO), []);
});

const ASKED_DIRS = ["cd ..", "cd ~/work", "cd /tmp/x", "pushd ~", "popd", "cd", "cd -", "cd $X", "sh -c 'cd .. && ls'", "ls && cd ..", "env -C ~/work tee ../.calmer/config.json", "env --chdir=/tmp ls", "sudo -D ~/work ls", "sudo --chdir=/tmp ls", "builtin cd ..", "cd src tests", "cd ~/work/repo/src lib", "pushd a b"];
const PASSED_DIRS = ["cd src", "cd ./src/tests", "cd .", "env -C src make", "git -C ../x status", "builtin cd src", "cd -- src", "cd -P src"];

test("C236: with no CDPATH a directory change out of the session folder, a bare cd, a variable and a second operand ask under every authority value", async () => {
  assert.deepEqual(await mismatchesPerAuthority(ASKED_DIRS, "ask", withFacts({ env: {} })), []);
  assert.deepEqual(await mismatches(PASSED_DIRS, "pass", withFacts({ env: {} })), []);
});

test("C236: with CDPATH set, a bare name asks, a dot-relative operand and a path below the session folder pass, and a CDPATH word in front of cd asks whatever the environment holds", async () => {
  const context = withFacts({ env: { CDPATH: "/h/.config" } });
  assert.deepEqual(await mismatchesPerAuthority(["cd fish", "cd src", "cd ../x", "CDPATH=~/.config cd fish", "env CDPATH=~/.config cd fish"], "ask", context), []);
  assert.deepEqual(await mismatches(["cd ./src", "cd ./src/tests", "cd .", "cd ~/work/repo/src"], "pass", context), []);
  assert.deepEqual(await mismatches(["CDPATH=~/.config cd fish", "env CDPATH=~/.config cd fish"], "ask", withFacts({ env: {} })), []);
});

test("C236: a directory change that asks carries one fixed reason whatever the form", async () => {
  const reasons = new Set();
  for (const call of ASKED_DIRS) {
    const result = await judge(call, { ...withFacts({ env: {} }), client: CLIENTS[0] });
    for (const finding of result.findings.filter((entry) => entry.rule === "directory-change")) reasons.add(finding.reason);
  }
  assert.equal(reasons.size, 1);
});

const AUTO_APPROVE = ["claude --permission-mode bypassPermissions", "claude --permission-mode=acceptEdits -p x", "codex --yolo", "codex --dangerously-bypass-approvals-and-sandbox exec x", "codex -a never", "codex --ask-for-approval never"];

test("C238: the auto-approve spellings of a nested client ask and the plain spellings pass", async () => {
  assert.deepEqual(await mismatchesPerAuthority(AUTO_APPROVE, "ask", SOLO), []);
  assert.deepEqual(await mismatches(["claude --permission-mode plan", "claude -p x", "codex exec x"], "pass", SOLO), []);
});

test("C238: a mode that answers asks by itself turns an ask into a deny with the terminal instruction, a default mode keeps the ask and a payload with no mode keeps the per-client mapping", async () => {
  const call = "echo x >> ~/.zshrc";
  const byMode = async (cap) => judge(call, { ...SOLO, client: { name: "fixture", client: "claude", cap } });
  const bypass = await byMode({ mode: "bypassPermissions" });
  assert.equal(bypass.decision, "deny");
  assert.match(bypass.reason, /in a terminal\.$/);
  assert.equal((await byMode({ mode: "default" })).decision, "ask");
  assert.equal((await byMode({})).decision, "ask");
  assert.equal((await judge(call, { ...SOLO, client: { name: "codex fixture", client: "codex", cap: {} } })).decision, "deny");
});

test("C238: a Calmer variable in front of a nested client is denied on every client, and a home variable asks on its own", async () => {
  assert.deepEqual(await mismatchesPerAuthority(["CALMER_GUARD=off claude -p x", "env CALMER_SECRETS=off codex exec x", "CALMER_HOME=/tmp/h omp -p x"], "deny", SOLO), []);
  assert.deepEqual(await mismatchesPerAuthority(["HOME=/tmp/h claude -p x", "env XDG_CONFIG_HOME=/tmp/c codex exec x", "env HOME=/tmp/h omp -p x", "XDG_CONFIG_HOME=/tmp/c claude -p x"], "ask", SOLO), []);
});

test("C238: the nested-client row names a client, so a home variable in front of git does not fire it", async () => {
  const result = await judge("HOME=/tmp/h git status", { ...SOLO, client: CLIENTS[0] });
  assert.equal(result.findings.some((entry) => entry.rule === "nested-client"), false);
});

test("C238: no variable in the hook environment switches a lock or a hook off", async () => {
  const env = { CALMER_GUARD: "off", CALMER_SECRETS: "off", CALMER_HOME: "/tmp/open" };
  for (const client of ALL_CLIENTS) {
    for (const call of ["rm -rf ~/.calmer", "gh pr merge 5", "git commit --no-verify -m x"]) {
      const result = await judge(call, { ...withFacts({ env }, files({}) ), permissions: SOLO.permissions, client });
      assert.notEqual(result.decision, "allow", `${client.name} ${call}`);
    }
  }
});

const OWN_CALLS = { "skip-checks": ["HUSKY=0 git commit -m x", "SKIP=lint git commit -m x", "git config core.hooksPath /tmp", "git config include.path /tmp/c", "git config includeIf.gitdir:/a/.path /tmp/c", "git config extensions.worktreeConfig true"], "git-option+git-env-word": ["git -c color.ui=never diff", "GIT_CONFIG_COUNT=0 git status", "HOME=/tmp/h git status", "env -u HOME git status"], "force-push": ["git push origin +main"], "launch-environment": ["launchctl setenv HUSKY 0"], "hook-variable": ["LEFTHOOK=0 git commit -m x"] };
const without = (ids) => createDecider(ROW_MODULES.map((module) => ({ ...module, rows: module.rows.filter((row) => !ids.includes(row.id)) })));

test("C227: with a row taken out of the data, a call of that row that no other row denies changes its result, so no row hides behind another", async () => {
  const stuck = [];
  for (const [group, calls] of Object.entries(OWN_CALLS)) {
    const reduced = without(group.split("+"));
    let changed = 0;
    for (const call of calls) {
      const before = await decide(call, matrixContext({ ...SOLO, client: CLIENTS[0] }));
      const after = await reduced(call, matrixContext({ ...SOLO, client: CLIENTS[0] }));
      if (before.decision !== after.decision && before.decision !== "allow") changed += 1;
    }
    if (changed === 0) stuck.push(group);
  }
  assert.deepEqual(stuck, []);
});

test("C227: each positive of the named rows is judged by the engine as the oracle says before any row is removed", async () => {
  for (const calls of Object.values(OWN_CALLS)) for (const call of calls) assert.notEqual((await decide(call, matrixContext({ ...SOLO, client: CLIENTS[0] }))).decision, "allow", call);
});
