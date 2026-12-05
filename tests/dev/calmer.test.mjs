import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { bufferIo } from "../tools/gate/cli.mjs";
import { DEV_COMMAND, ENTRY, main } from "../tools/dev/calmer.mjs";
import { EXIT } from "../tools/gate/errors.mjs";
import { REPO_ROOT } from "../gate/helpers.mjs";

function recorder(result) {
  const calls = [];
  const run = (command, args, options) => {
    calls.push({ command, args, options });
    return result;
  };
  return { calls, run };
}

test("dev:calmer runs the calmer entry of this repository with every argument and returns its exit code", async () => {
  const { calls, run } = recorder({ status: 3 });
  const io = bufferIo();
  const code = await main(["config", "move", "github.com/a/b", "github.com/a/c"], io, { run });
  assert.equal(code, 3);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].command, process.execPath);
  assert.deepEqual(calls[0].args, [ENTRY, "config", "move", "github.com/a/b", "github.com/a/c"]);
});

test("the entry that dev:calmer runs is the calmer script of the plugin and it exists", () => {
  assert.equal(ENTRY, join(REPO_ROOT, "plugins", "calmer", "skills", "calmer", "scripts", "calmer.mjs"));
  assert.ok(existsSync(ENTRY));
});

test("dev:calmer hands the terminal, the working directory and the environment to the child", async () => {
  const { calls, run } = recorder({ status: 0 });
  const io = bufferIo({ env: { CALMER_HOME: "/x/home" }, cwd: "/x/repo" });
  await main(["init"], io, { run });
  assert.equal(calls[0].options.stdio, "inherit");
  assert.equal(calls[0].options.cwd, "/x/repo");
  assert.deepEqual(calls[0].options.env, { CALMER_HOME: "/x/home" });
});

test("dev:calmer with no argument starts calmer with no argument, so calmer prints its own usage", async () => {
  const { calls, run } = recorder({ status: 0 });
  const code = await main([], bufferIo(), { run });
  assert.equal(code, EXIT.ok);
  assert.deepEqual(calls[0].args, [ENTRY]);
});

test("a child that a signal ended fails with exit 1 and names the signal", async () => {
  const io = bufferIo();
  const code = await main(["status"], io, { run: recorder({ status: null, signal: "SIGTERM" }).run });
  assert.equal(code, EXIT.failed);
  assert.match(io.stderr(), /SIGTERM/);
});

test("a child that did not start fails with exit 1 and names the error", async () => {
  const io = bufferIo();
  const code = await main(["status"], io, { run: recorder({ error: new Error("spawn node ENOENT") }).run });
  assert.equal(code, EXIT.failed);
  assert.match(io.stderr(), /spawn node ENOENT/);
});

test("the command that the dev flow prints is npm run dev:calmer, and package.json runs this file under that name", () => {
  const scripts = JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf8")).scripts;
  assert.equal(DEV_COMMAND, "npm run dev:calmer");
  assert.equal(scripts["dev:calmer"], "node tests/tools/dev/calmer.mjs");
});
