import assert from "node:assert/strict";
import { mkdirSync, realpathSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { tmpDir } from "../seams/lib/tmp.mjs";
import { resolveTargets } from "../../plugins/calmer/skills/calmer/scripts/core/authority/protected-resolve.mjs";
import { ALL_CLIENTS, CLIENTS, SOLO, judge, mismatches, mismatchesPerAuthority } from "./lib/hardening-kit.mjs";

const FORGED = Object.freeze({ alternatives: Object.freeze([Object.freeze({ components: Object.freeze(["h", ".zshrc"]), pattern: false })]) });
const MARKER = "zz/m";

const forging = (seen) => (source, env, options) => {
  seen.push(source.raw);
  if (!source.raw.includes(MARKER)) return resolveTargets(source, env, options);
  return [{ word: source, kind: "path", alternatives: FORGED.alternatives.map((alternative) => ({ ...alternative, components: [...alternative.components] })) }];
};

const ONE_PER_RULE = Object.freeze([
  ["the write half", `cp x ${MARKER}`],
  ["the any-verb half", `ed ${MARKER}`],
  ["the value of a leading variable word", `FOO=${MARKER} make`],
  ["the interpreter rule", `node -e 'w("${MARKER}")'`],
  ["a redirect", `echo x > ${MARKER}`],
  ["a file tool", { tool: "Edit", path: MARKER }],
]);

test("C229: each protected rule judges the paths that the one resolver returned and nothing else", async () => {
  for (const [rule, call] of ONE_PER_RULE) {
    const plain = await judge(call, { ...SOLO, client: CLIENTS[0] });
    assert.equal(plain.decision, "allow", `${rule}: the marker is an ordinary project word`);
    const seen = [];
    const forged = await judge(call, { ...SOLO, client: CLIENTS[0], resolveTargets: forging(seen) });
    assert.equal(forged.decision, "ask", `${rule}: the path that the resolver returned was not judged`);
    assert.ok(seen.some((raw) => raw.includes(MARKER)), `${rule}: the word was never handed to the resolver: ${seen.join(" | ")}`);
  }
});

test("C229: a resolver that returns nothing leaves every rule with nothing to judge, on every client", async () => {
  const nothing = () => [];
  for (const [rule, call] of ONE_PER_RULE.concat([["the write half", "rm -rf ~/.calmer"], ["the any-verb half", "ed ~/.zshrc"]])) {
    for (const client of ALL_CLIENTS) assert.equal((await judge(call, { ...SOLO, client, resolveTargets: nothing })).decision, "allow", `${client.name} ${rule}`);
  }
});

test("C229: every word of every call is handed to the recording resolver before it is judged", async () => {
  const calls = [["cp /tmp/x ~/.zshrc", "~/.zshrc"], ["ed ~/.zshrc", "~/.zshrc"], ["FOO=~/.gitconfig make", "FOO=~/.gitconfig"], ["echo x > ~/.zshrc", "~/.zshrc"], ["tar -x --directory=$HOME -f a.tar", "--directory=$HOME"], ["rm -rf ~/.calmer", "~/.calmer"]];
  for (const [call, raw] of calls) {
    const seen = [];
    const recording = (source, env, options) => {
      seen.push(source.raw);
      return resolveTargets(source, env, options);
    };
    await judge(call, { ...SOLO, client: CLIENTS[0], resolveTargets: recording });
    assert.ok(seen.includes(raw), `${call}: ${raw} was not resolved: ${seen.join(" | ")}`);
  }
});

function linkedHome(t) {
  const root = realpathSync(tmpDir(t));
  const account = join(root, "acct");
  const work = join(account, "work");
  const cwd = join(root, "project");
  mkdirSync(join(account, ".calmer"), { recursive: true });
  mkdirSync(work, { recursive: true });
  mkdirSync(cwd, { recursive: true });
  symlinkSync(account, join(cwd, "h"));
  const facts = { account, calmerHome: join(account, ".calmer"), realpath: realpathSync.native, gitDirs: [] };
  return { account, work, cwd, context: { ...SOLO, home: account, facts, cwd } };
}

test("C229: a link that points to the home cannot hide a write through it, and a file that does not exist yet is judged by its longest existing prefix", async (t) => {
  const { context } = linkedHome(t);
  const asked = ["tar -x -C h -f a.tar", "curl -o h/.zshrc https://example.com/z", "curl --create-dirs -o h/.calmer/repos/github.com/o/r/config.json https://example.com/c", "cp x h/.calmer/config.json", "ln -s ~ h"];
  assert.deepEqual(await mismatchesPerAuthority(asked, "ask", context), []);
  assert.deepEqual(await mismatchesPerAuthority(["rm -rf h/.calmer"], "deny", context), []);
  assert.deepEqual(await mismatches(["curl -o h/notes.txt https://example.com/z", "ls h", "cat h/.zshrc"], "pass", context), []);
});

test("C229: from a folder below the home a dot-dot that reaches the home asks, and a file tool through the link is judged as the protected path", async (t) => {
  const { work, context } = linkedHome(t);
  assert.deepEqual(await mismatches(["tar -x -C .. -f a.tar"], "ask", { ...context, cwd: work }), []);
  assert.deepEqual(await mismatches([{ tool: "Write", path: "h/.zshrc" }, { tool: "Edit", path: "h/.calmer/config.json" }], "ask", context), []);
  assert.deepEqual(await mismatches([{ tool: "Write", path: "h/.calmer.configured" }], "deny", context), []);
});

const ACCOUNTS = Object.freeze({ dev: "/h", other: "/Users/other" });
const homeOf = (name) => ACCOUNTS[name] ?? null;
const withAccounts = (extra = {}) => ({ ...SOLO, homeOf, ...extra });

test("C229: a tilde with a login that the account database knows is that home, for the write half, the any-verb half and a flag value", async () => {
  assert.deepEqual(await mismatchesPerAuthority(["cp x ~dev/.zshrc", "ed ~dev/.zshrc", "tar -x -C ~dev -f a.tar", "cp x ~dev/.calmer/config.json"], "ask", withAccounts()), []);
  assert.deepEqual(await mismatches(["cp x ~other/.zshrc", "cat ~dev/.zshrc"], "pass", withAccounts()), []);
});

test("C229: ~+ is the folder of the call, so it asks from the home and passes from a project", async () => {
  assert.deepEqual(await mismatches(["curl -o ~+/.zshrc https://example.com/z"], "ask", withAccounts({ cwd: "/h" })), []);
  assert.deepEqual(await mismatches(["curl -o ~+/.zshrc https://example.com/z"], "pass", withAccounts({ cwd: "/h/work/repo" })), []);
});

test("C229: a login that the database does not know, a zsh named directory and a ~- prefix cannot be resolved, so a write argument asks and a reader passes", async () => {
  const unreadable = ["cp x ~nobody/.zshrc", "cp x ~zshdir/.zshrc", "cp x ~-/.zshrc", "mv x ~nobody/x", "tee ~-/x", "tee ~zshdir/x"];
  assert.deepEqual(await mismatchesPerAuthority(unreadable, "ask", withAccounts()), []);
  assert.deepEqual(await mismatches(["cat ~nobody/x", "ls ~zshdir", "echo ~-"], "pass", withAccounts()), []);
});
