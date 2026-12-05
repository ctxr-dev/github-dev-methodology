import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { test } from "node:test";
import { REASON_MAX } from "../../plugins/calmer/skills/calmer/scripts/core/launcher-contract.mjs";
import { release } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs";
import { SESSION_A, SESSION_B, fenceEnv, sh } from "./lib/fence-env.mjs";

const ruleOf = (found) => (found === null ? null : /^([a-z-]+):/.exec(found.r)[1]);
const MAIN = "fence-main-checkout";
const OTHER = "fence-other-session";
const FENCED = ["claude", "omp"];

async function leased(t, key = "ABC-1", branch = "feat/abc-1") {
  const env = fenceEnv(t);
  const own = await env.lease(SESSION_A, key, branch);
  return { env, own, main: realpathSync(env.repo) };
}

test("no live lease, no fence: an edit and a command aimed at the main checkout make no decision", async (t) => {
  const env = fenceEnv(t);
  for (const client of FENCED) {
    assert.equal(await env.edit(client, join(env.repo, "README.md")), null, client);
    assert.equal(await env.shell(client, "git reset --hard"), null, client);
  }
});

test("Codex has no fence: another lease's worktree and the main checkout are left alone", async (t) => {
  const { env, main } = await leased(t);
  const other = await env.lease(SESSION_B, "ABC-2", "feat/abc-2");
  const file = (path) => env.fileCall("claude", [path], { tool: "apply_patch", cwd: main });
  assert.equal(await env.judge("codex", file(join(other, "README.md"))), null);
  assert.equal(await env.judge("codex", file(join(main, "README.md"))), null);
  assert.equal(await env.judge("codex", env.shellCall("claude", "git reset --hard", { cwd: main })), null);
});

test("a write to the main checkout is denied and the reason names calmer work", async (t) => {
  const { env, own, main } = await leased(t);
  const tools = { claude: ["Edit", "Write", "MultiEdit", "NotebookEdit"], omp: ["edit", "write"] };
  for (const [client, names] of Object.entries(tools)) {
    for (const tool of names) {
      const found = await env.judge(client, env.fileCall(client, [join(main, "README.md")], { tool, cwd: own }));
      assert.equal(found.d, "deny", `${client} ${tool}`);
      assert.equal(ruleOf(found), MAIN);
      assert.match(found.r, /calmer work/);
      assert.ok(found.r.length <= REASON_MAX && /^[\x20-\x7e]+$/.test(found.r));
    }
  }
});

test("a call that is not a file write or a shell command, and a call with no usable path, make no decision", async (t) => {
  const { env, own, main } = await leased(t);
  const calls = [
    env.callOf({ tool: "Read", kind: "read", text: null, paths: [join(main, "README.md")], cwd: own }),
    env.callOf({ tool: "mcp__x__y", kind: "mcp", text: null, paths: [], name: "mcp__x__y", fields: { path: join(main, "a") }, cwd: own }),
    env.callOf({ tool: "Edit", kind: "file", text: null, paths: [], cwd: own }),
    env.callOf({ tool: "Edit", kind: "file", text: null, paths: [null, "", 7], cwd: own }),
    env.callOf({ tool: "Edit", kind: "file", text: null, paths: "x", cwd: own }),
    env.callOf({ tool: "Other", kind: "other", text: null, paths: [], cwd: own }),
  ];
  for (const call of calls) assert.equal(await env.judge("claude", call), null, JSON.stringify(call));
});

test("every path of a call is judged and the first one that breaks the fence denies", async (t) => {
  const { env, own, main } = await leased(t);
  const paths = [join(own, "a.txt"), join(main, "b.txt")];
  assert.equal(ruleOf(await env.judge("omp", env.fileCall("omp", paths, { cwd: own }))), MAIN);
  assert.equal(await env.judge("omp", env.fileCall("omp", paths.slice(0, 1), { cwd: own })), null);
});

test("a nested native worktree below the main path is not the main checkout", async (t) => {
  const { env, main } = await leased(t);
  const nested = join(main, ".claude", "worktrees", "x");
  mkdirSync(join(main, ".claude", "worktrees"), { recursive: true });
  sh(env.repo, "worktree", "add", "-q", "-b", "nested", nested);
  for (const client of FENCED) {
    assert.equal(await env.edit(client, join(nested, "README.md"), { cwd: nested }), null, client);
    assert.equal(ruleOf(await env.edit(client, join(main, "README.md"), { cwd: nested })), MAIN, client);
  }
});

test("a detached worktree with no lease is not fenced", async (t) => {
  const { env, main } = await leased(t);
  const detached = join(env.base, "detached");
  sh(env.repo, "worktree", "add", "-q", "--detach", detached);
  assert.equal(await env.edit("claude", join(detached, "README.md"), { cwd: main }), null);
});

test("a new file is judged by the nearest existing folder", async (t) => {
  const { env, own, main } = await leased(t);
  const fresh = (root) => join(root, "brand", "new", "deep", "file.txt");
  for (const client of FENCED) {
    assert.equal(ruleOf(await env.edit(client, fresh(main), { cwd: own })), MAIN, client);
    assert.equal(await env.edit(client, fresh(own), { cwd: own }), null, client);
  }
});

test("the payload cwd decides a relative path and the hook process cwd is never used", async (t) => {
  const { env, own, main } = await leased(t);
  assert.equal(await env.edit("claude", "README.md", { cwd: own }), null);
  assert.equal(ruleOf(await env.edit("claude", "README.md", { cwd: main })), MAIN);
  assert.equal(await env.edit("claude", "README.md", { cwd: null }), null);
  assert.equal(await env.edit("claude", "README.md", { cwd: "relative/dir" }), null);
  const before = process.cwd();
  process.chdir(main);
  try {
    assert.equal(await env.edit("claude", "README.md", { cwd: own }), null);
    assert.equal(await env.edit("claude", "README.md", { cwd: null }), null);
    assert.equal(await env.shell("claude", "git reset --hard", { cwd: own }), null);
    assert.equal(ruleOf(await env.edit("claude", relative(own, join(main, "README.md")), { cwd: own })), MAIN);
  } finally {
    process.chdir(before);
  }
});

test("the session's own worktree is allowed, and a subagent that shares the session id is too", async (t) => {
  const { env, own } = await leased(t);
  for (const client of FENCED) {
    assert.equal(await env.edit(client, join(own, "README.md"), { cwd: own }), null, client);
    const sub = env.fileCall(client, [join(own, "README.md")], { cwd: own });
    assert.equal(await env.judge(client, sub, {}), null, `${client} subagent`);
  }
});

test("another session's worktree is denied with the adopt message", async (t) => {
  const { env, own } = await leased(t);
  const theirs = await env.lease(SESSION_B, "ABC-2", "feat/abc-2");
  for (const client of FENCED) {
    const found = await env.edit(client, join(theirs, "README.md"), { cwd: own });
    assert.equal(ruleOf(found), OTHER, client);
    assert.match(found.r, /another session holds this worktree: run `calmer adopt`/);
    assert.equal(ruleOf(await env.edit(client, join(own, "README.md"), { cwd: theirs, sessionId: SESSION_B.id })), OTHER, `${client} swapped`);
  }
});

test("a payload with no session id cannot prove it holds the lease", async (t) => {
  const { env, own } = await leased(t);
  assert.equal(ruleOf(await env.edit("claude", join(own, "README.md"), { cwd: own, sessionId: null })), OTHER);
  assert.equal(ruleOf(await env.edit("claude", join(own, "README.md"), { cwd: own, sessionId: "" })), OTHER);
});

test("a symlink inside the own worktree is judged by the file it points to", async (t) => {
  const { env, own, main } = await leased(t);
  env.link(join(main, "README.md"), join(own, "link.md"));
  assert.equal(ruleOf(await env.edit("claude", join(own, "link.md"), { cwd: own })), MAIN);
});

test("a released lease is not live and the fence is off", async (t) => {
  const { env, main } = await leased(t);
  assert.equal(ruleOf(await env.edit("claude", join(main, "README.md"))), MAIN);
  assert.equal((await release(env.kit(SESSION_A), { key: "ABC-1" })).exit, 0);
  assert.equal(await env.edit("claude", join(main, "README.md")), null);
});

test("permissions.write_fence false turns the fence off and any other value keeps it on", async (t) => {
  const { env, main } = await leased(t);
  const file = join(main, "README.md");
  assert.equal(await env.edit("claude", file, {}, { config: { "permissions.write_fence": false } }), null);
  for (const config of [{}, undefined, { "permissions.write_fence": true }, { "permissions.write_fence": "off" }, { permissions: { write_fence: false } }]) {
    assert.equal(ruleOf(await env.edit("claude", file, {}, { config })), MAIN, JSON.stringify(config));
  }
});

test("a home that is null or has no leases folder makes no decision and runs no git", async (t) => {
  const { env, main } = await leased(t);
  const refusing = { run: () => assert.fail("git ran") };
  assert.equal(await env.edit("claude", join(main, "README.md"), {}, { home: null, exec: refusing }), null);
  assert.equal(await env.edit("claude", join(main, "README.md"), {}, { home: join(env.base, "empty"), exec: refusing }), null);
});

test("a folder outside any work tree and a cwd inside the git folder mean no repository", async (t) => {
  const { env, main } = await leased(t);
  const outside = realpathSync(mkdtempSync(join(tmpdir(), "fence-out-")));
  t.after(() => rmSync(outside, { recursive: true, force: true }));
  assert.equal(await env.edit("claude", join(outside, "a.txt"), { cwd: outside }), null);
  assert.equal(await env.edit("claude", "HEAD", { cwd: join(main, ".git") }), null);
});

test("a repository with no leases is not fenced while another one has live leases", async (t) => {
  const { env } = await leased(t);
  const other = join(env.base, "other");
  mkdirSync(other);
  sh(other, "init", "-q", "-b", "main");
  sh(other, "remote", "add", "origin", "https://github.com/acme/other.git");
  assert.equal(await env.edit("claude", join(other, "a.txt"), { cwd: other }), null);
});

test("a second clone of the same remote with no lease of its own is not fenced", async (t) => {
  const { env } = await leased(t);
  const clone = join(env.base, "second-clone");
  sh(env.base, "clone", "-q", env.bare, clone);
  sh(clone, "remote", "set-url", "origin", "https://github.com/acme/widgets.git");
  assert.equal(await env.edit("claude", join(clone, "README.md"), { cwd: clone }), null);
});

test("git stash, reset and checkout aimed at the main checkout are denied and name calmer work", async (t) => {
  const { env, own, main } = await leased(t);
  const commands = ["git stash", "git stash push -m x", "git reset --hard HEAD~1", "git reset", "git checkout -- .", "git checkout main", "git checkout -b other"];
  for (const client of FENCED) {
    for (const text of commands) {
      const found = await env.shell(client, text, { cwd: main });
      assert.equal(ruleOf(found), MAIN, `${client}: ${text}`);
      assert.match(found.r, /calmer work/);
      assert.equal(await env.shell(client, text, { cwd: own }), null, `${client} own: ${text}`);
    }
  }
});

test("a -C folder, a cd in the same call and a nested shell all aim the command", async (t) => {
  const { env, own, main } = await leased(t);
  const theirs = await env.lease(SESSION_B, "ABC-2", "feat/abc-2");
  const cases = [
    [`git -C ${main} reset --hard`, MAIN],
    [`git -C ${relative(own, main)} stash`, MAIN],
    [`git -C ${theirs} checkout .`, OTHER],
    [`cd ${main} && git checkout .`, MAIN],
    [`cd ${theirs}; git reset --hard`, OTHER],
    [`bash -c 'cd ${main} && git stash'`, MAIN],
    [`git status && git -C ${main} reset --hard`, MAIN],
    [`git -C ${own} stash && git -C ${main} stash`, MAIN],
    [`(cd ${main} && git reset --hard)`, MAIN],
    [`cd ${own} && git -C ${main} reset --hard`, MAIN],
    [`git -C ${own} reset --hard`, null],
    [`cd ${own} && git reset --hard`, null],
    [`(cd ${main}; true); git reset --hard`, null],
  ];
  for (const [text, expected] of cases) assert.equal(ruleOf(await env.shell("claude", text, { cwd: own })), expected, text);
  assert.equal(ruleOf(await env.shell("claude", "bash -c 'git reset --hard'", { cwd: main })), MAIN);
});

test("another session's worktree is denied for git commands too, and the own one is not", async (t) => {
  const { env, own } = await leased(t);
  const theirs = await env.lease(SESSION_B, "ABC-2", "feat/abc-2");
  for (const client of FENCED) {
    assert.equal(ruleOf(await env.shell(client, "git reset --hard", { cwd: theirs })), OTHER, client);
    assert.equal(await env.shell(client, "git reset --hard", { cwd: own }), null, client);
  }
});

test("other git verbs, other programs and quoted words are not matched", async (t) => {
  const { env, main } = await leased(t);
  const passes = ["git status", "git log --oneline", "git diff", "git commit -m x", "git push origin feat", "git fetch", "ls", "rm -rf node_modules", `rm -rf ${join(main, "build")}`, 'echo "git reset --hard"', "grep stash notes.txt", "git worktree list", "npm test"];
  for (const text of passes) assert.equal(await env.shell("claude", text, { cwd: main }), null, text);
});

test("rm -rf of a folder below a worktree root is not matched", async (t) => {
  const { env, own } = await leased(t);
  const theirs = await env.lease(SESSION_B, "ABC-2", "feat/abc-2");
  for (const text of [`rm -rf ${join(own, "node_modules")}`, `rm -rf ${join(theirs, "dist")}`, "rm -rf node_modules", `rm -rf ${theirs}`]) assert.equal(await env.shell("claude", text, { cwd: own }), null, text);
});

test("a folder that the command builds at run time is an uncovered form and makes no decision", async (t) => {
  const { env, own, main } = await leased(t);
  for (const text of ['git -C "$MAIN" reset --hard', "git -C $(pwd)/.. stash", 'cd "$MAIN" && git reset --hard', "cd && git stash", "cd - && git stash", "cd ~/x && git stash", `git -C ~ reset`]) assert.equal(await env.shell("claude", text, { cwd: own }), null, text);
  assert.equal(ruleOf(await env.shell("claude", "git reset --hard", { cwd: main })), MAIN);
  assert.equal(ruleOf(await env.shell("claude", `cd "$MAIN" && git -C ${main} reset --hard`, { cwd: own })), MAIN);
});

test("a shell call with no text or no cwd makes no decision", async (t) => {
  const { env, main } = await leased(t);
  assert.equal(await env.judge("claude", env.shellCall("claude", null, { cwd: main })), null);
  assert.equal(await env.judge("claude", env.shellCall("claude", "git reset --hard", { cwd: null })), null);
});

test("a subagent edit in its own leased worktree is allowed, and a foreign worktree is denied (W3)", async (t) => {
  const { env, own } = await leased(t, "ABC-9", "feat/abc-9");
  const theirs = await env.lease(SESSION_B, "ABC-10", "feat/abc-10");
  const sub = { sessionId: `${SESSION_A.id}-sub`, agentKind: "sub", parentSessionId: SESSION_A.id };
  for (const client of FENCED) {
    assert.equal(await env.edit(client, join(own, "README.md"), { cwd: own, ...sub }), null, `${client} own`);
    assert.equal(ruleOf(await env.edit(client, join(theirs, "README.md"), { cwd: own, ...sub })), OTHER, `${client} foreign`);
  }
});
