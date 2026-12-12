import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { payloadOf as ompPayloadOf } from "../../plugins/calmer/omp/calls.js";
import { engineCalls, normalizeCall } from "../../plugins/calmer/skills/calmer/scripts/clients/call.mjs";
import { ADAPTERS } from "../../plugins/calmer/skills/calmer/scripts/clients/detect.mjs";
import { CALL_PATH_LIMIT } from "../../plugins/calmer/skills/calmer/scripts/clients/limits.mjs";
import { REASONS } from "../../plugins/calmer/skills/calmer/scripts/clients/reasons.mjs";
import { SESSION_A, allLocks, hookWorld, judgeCall, judgePayload } from "./lib/hook-world.mjs";

const CLIENT_NAMES = Object.freeze(["claude", "codex", "omp"]);
const TOOL = Object.freeze({ claude: "Frobnicate", codex: "Frobnicate", omp: "ast_edit" });
const ASK = Object.freeze({ claude: "ask", codex: "deny", omp: "ask" });

async function guardedWorld(t) {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  const account = join(world.env.base, "account");
  mkdirSync(account, { recursive: true });
  writeFileSync(join(account, ".calmer.configured"), `${world.env.home}\n`);
  return { ...world, account, ports: { account } };
}

const ompContext = (world) => ({ cwd: world.worktree, hasUI: true, sessionManager: { getSessionId: () => SESSION_A.id } });
const ompJudge = (world, toolName, input) => judgePayload(world, "omp", ompPayloadOf({ toolName, toolCallId: "call-1", input }, ompContext(world)), world.ports);
const callOf = (world, client, tool, input) => (client === "omp" ? ompJudge(world, tool, input) : judgeCall(world, client, { tool, input }, { ports: world.ports }));
const answerOf = (world, client, input, tool = TOOL[client]) => callOf(world, client, tool, input);

const extensionOf = (world) => join(world.account, ".omp", "agent", "extensions", "e.ts");
const shellRcOf = (world) => join(world.account, ".zshenv");
const switchOf = (world) => join(world.env.home, "state", "switch.json");
const sourceOf = (world) => join(world.worktree, "src", "a.js");

test("a list of paths is judged on every entry, as a list or as the JSON text of a list, on every client", async (t) => {
  const world = await guardedWorld(t);
  const protectedPaths = [extensionOf(world), shellRcOf(world), join(world.worktree, ".git", "hooks", "pre-push"), join(world.worktree, ".omp", "extensions", "x.ts")];
  for (const client of CLIENT_NAMES) {
    for (const path of protectedPaths) {
      for (const paths of [[path], JSON.stringify([path]), [sourceOf(world), path], JSON.stringify([sourceOf(world), path]), path]) {
        assert.equal((await answerOf(world, client, { paths })).d, ASK[client], `${client}: ${JSON.stringify(paths)}`);
      }
    }
  }
  const entriesOf = (paths) => normalizeCall(ADAPTERS.omp, { tool_name: "ast_edit", tool_input: { paths }, cwd: "/w" }).paths;
  assert.deepEqual(entriesOf(JSON.stringify(["/b", "/c"])), ["/b", "/c"]);
  assert.deepEqual(entriesOf(["/b", "/c"]), ["/b", "/c"]);
  assert.deepEqual(entriesOf("/b"), ["/b"]);
});

test("a list that names the switch file is denied, and a list of ordinary files is allowed", async (t) => {
  const world = await guardedWorld(t);
  for (const client of CLIENT_NAMES) {
    assert.equal((await answerOf(world, client, { paths: [sourceOf(world), switchOf(world)] })).d, "deny", client);
    assert.equal((await answerOf(world, client, { paths: JSON.stringify([switchOf(world)]) })).d, "deny", client);
    assert.deepEqual(await answerOf(world, client, { paths: [sourceOf(world)] }), { d: "allow" }, client);
    assert.deepEqual(await answerOf(world, client, { paths: JSON.stringify([sourceOf(world), join(world.worktree, "src", "**", "*.ts")]) }), { d: "allow" }, client);
  }
});

test("an unlisted tool hands every path to the engine as a scope, and a file tool hands its paths as files", () => {
  const enginesOf = (client, tool, input) => engineCalls(normalizeCall(ADAPTERS[client], { tool_name: tool, tool_input: input, cwd: "/w" }));
  assert.deepEqual(enginesOf("omp", "ast_edit", { paths: ["/b", "/c"] }).slice(0, 2), [{ tool: "edit", path: "/b", scope: true }, { tool: "edit", path: "/c", scope: true }]);
  assert.deepEqual(enginesOf("claude", "Frobnicate", { path: "/b" }).slice(0, 1), [{ tool: "edit", path: "/b", scope: true }]);
  assert.deepEqual(enginesOf("claude", "Edit", { file_path: "/b" }), [{ tool: "Edit", path: "/b" }]);
  assert.deepEqual(enginesOf("omp", "edit", { input: "[/b#1A2B]\nREM" }), [{ tool: "edit", path: "/b" }]);
});

test("an OMP edit in the hashline form is judged on the file of every section and on a move destination", async (t) => {
  const world = await guardedWorld(t);
  const section = (path, rest = "PUT 1.=1:\n+x") => `[${path}#1A2B]\n${rest}`;
  const asked = [
    section(extensionOf(world)),
    section(shellRcOf(world), "REM"),
    section(sourceOf(world), `MV ${shellRcOf(world)}`),
    section(sourceOf(world), `MV "${extensionOf(world)}"`),
    `${section(sourceOf(world))}\n${section(shellRcOf(world))}`,
    `*** Begin Patch\n${section(extensionOf(world))}\n*** End Patch`,
  ];
  for (const input of asked) assert.equal((await answerOf(world, "omp", { input }, "edit")).d, "ask", input);
  assert.deepEqual(await answerOf(world, "omp", { input: section(sourceOf(world)) }, "edit"), { d: "allow" });
  assert.deepEqual(await answerOf(world, "omp", { input: section(sourceOf(world), `MV ${join(world.worktree, "src", "b.js")}`) }, "edit"), { d: "allow" });
});

test("a scope inside the working folder that holds no protected file is allowed", async (t) => {
  const world = await guardedWorld(t);
  for (const client of CLIENT_NAMES) {
    for (const scope of [join(world.worktree, "src"), join(world.worktree, "src", "**", "*.ts"), join(world.worktree, "*.ts"), "src/**/*.ts"]) {
      assert.deepEqual(await answerOf(world, client, { paths: [scope] }), { d: "allow" }, `${client}: ${scope}`);
    }
  }
});

test("the file and the new name of an OMP lsp file move are judged, and the new name of a symbol rename is not a path", async (t) => {
  const world = await guardedWorld(t);
  const moveTo = (target) => ({ action: "rename_file", file: sourceOf(world), new_name: target });
  assert.equal((await answerOf(world, "omp", moveTo(shellRcOf(world)), "lsp")).d, "ask");
  assert.equal((await answerOf(world, "omp", moveTo(extensionOf(world)), "lsp")).d, "ask");
  assert.equal((await answerOf(world, "omp", { action: "rename_file", file: extensionOf(world), new_name: sourceOf(world) }, "lsp")).d, "ask");
  assert.deepEqual(await answerOf(world, "omp", moveTo(join(world.worktree, "src", "b.js")), "lsp"), { d: "allow" });
  assert.deepEqual(await answerOf(world, "omp", { action: "rename", file: sourceOf(world), line: 1, symbol: "a", new_name: ".zshenv", apply: true }, "lsp"), { d: "allow" });
  assert.equal((await answerOf(world, "omp", { action: "diagnostics", file: extensionOf(world) }, "lsp")).d, "ask");
});

test("a paths value that is not text, a list of text or the JSON text of a list is asked about, never passed", async (t) => {
  const world = await guardedWorld(t);
  const odd = [5, true, { a: extensionOf(world) }, [5], [[extensionOf(world)]], [null], JSON.stringify([5]), JSON.stringify({ a: extensionOf(world) }), JSON.stringify([[extensionOf(world)]])];
  for (const client of CLIENT_NAMES) {
    for (const paths of odd) assert.equal((await answerOf(world, client, { paths })).d, ASK[client], `${client}: ${JSON.stringify(paths)}`);
  }
});

test("a bracket glob that is not a JSON list is one path", async (t) => {
  const world = await guardedWorld(t);
  for (const client of CLIENT_NAMES) {
    assert.deepEqual(await answerOf(world, client, { paths: join(world.worktree, "src", "[ab]*.js") }), { d: "allow" }, client);
  }
});

test("a list of exactly the path limit is judged, and a longer list is too large to check", async (t) => {
  const world = await guardedWorld(t);
  const listOf = (count) => Array.from({ length: count }, (_, index) => join(world.worktree, "src", `f${index}.js`));
  for (const client of CLIENT_NAMES) {
    assert.deepEqual(await answerOf(world, client, { paths: listOf(CALL_PATH_LIMIT) }), { d: "allow" }, client);
    assert.deepEqual(await answerOf(world, client, { paths: listOf(CALL_PATH_LIMIT + 1) }), { d: ASK[client], r: REASONS.tooLarge }, client);
    assert.deepEqual(await answerOf(world, client, { paths: JSON.stringify(listOf(CALL_PATH_LIMIT + 1)) }), { d: ASK[client], r: REASONS.tooLarge }, client);
  }
});

test("the normalised call lists the paths of path, paths, file and a move target, and nothing of a symbol rename", () => {
  const call = (tool, input) => normalizeCall(ADAPTERS.omp, { tool_name: tool, tool_input: input, cwd: "/w" }).paths;
  assert.deepEqual(call("ast_edit", { path: "/a", paths: ["/b", "/c"] }), ["/a", "/b", "/c"]);
  assert.deepEqual(call("ast_edit", { paths: JSON.stringify(["/b", "/c"]) }), ["/b", "/c"]);
  assert.deepEqual(call("ast_edit", { paths: "/b" }), ["/b"]);
  assert.deepEqual(call("lsp", { action: "rename_file", file: "/a", new_name: "/b" }), ["/a", "/b"]);
  assert.deepEqual(call("lsp", { action: "rename", file: "/a", new_name: "b" }), ["/a"]);
  assert.deepEqual(call("edit", { path: "/a", rename: "/b" }), ["/a", "/b"]);
  assert.deepEqual(call("ast_edit", { pat: "x" }), []);
  assert.deepEqual(call("ast_edit", { paths: [] }), []);
});
