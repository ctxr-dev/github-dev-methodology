import assert from "node:assert/strict";
import { test } from "node:test";
import { checkPush } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/pushscan.mjs";
import { readCopy } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/status.mjs";
import { commitFile, execFor, makeRepo } from "./gitfix.mjs";
import { DATA_DIR, NOW, newEnv } from "./helpers.mjs";

const TEXTS = readCopy(DATA_DIR);
const REPO = "github.com/acme/shop";
const FAILED = { status: 128, signal: null, stdout: "", stderr: "", error: null };

function failing({ command, result }) {
  return (exec) => ({
    ...exec,
    run: command === "rev-list" ? (tool, args, options) => (args[0] === command ? result : exec.run(tool, args, options)) : exec.run,
    execStream: command === "rev-list" ? exec.execStream : (tool, args, options) => (args[0] === command ? Promise.resolve(result) : exec.execStream(tool, args, options)),
  });
}

async function pushWith(wrap) {
  const env = newEnv();
  const repo = makeRepo();
  commitFile(repo.work, "a.txt", "nothing secret\n");
  const exec = wrap(execFor(env.home));
  const deps = { ...env, ...repo, exec, cwd: repo.work, root: repo.work, repo: REPO, texts: TEXTS, words: ["git", "push"], clock: () => NOW };
  return checkPush(deps);
}

const CASES = [
  ["rev-list exits non-zero", { command: "rev-list", result: FAILED }],
  ["diff-tree exits non-zero", { command: "diff-tree", result: { status: 1, stopped: false } }],
  ["diff-tree is stopped before its end", { command: "diff-tree", result: { status: 0, stopped: true } }],
  ["cat-file exits non-zero", { command: "cat-file", result: { status: 1, stopped: false } }],
  ["cat-file is stopped before its end", { command: "cat-file", result: { status: 0, stopped: true } }],
];

test("a push whose range, diff or message read fails or is stopped is denied as unreadable and never read as clean", async () => {
  assert.equal((await pushWith((exec) => exec)).decision, "allow");
  for (const [label, how] of CASES) {
    const result = await pushWith(failing(how));
    assert.equal(result.decision, "deny", label);
    assert.match(result.reason, /could not read the push; run `calmer secrets scan [0-9a-f]{16}`/, label);
  }
});
