import assert from "node:assert/strict";
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { after, before, test } from "node:test";
import { HANG_GUARD_MS, copyProduct, makeAccount, pointAtAccount, stamp } from "./lib/sandbox.mjs";
import { OTHER_LABELS, REAL, makeRoots } from "./lib/plugin-roots.mjs";

const CLIENTS = [
  { client: "claude", file: "hooks.json", variable: "CLAUDE_PLUGIN_ROOT" },
  { client: "codex", file: "codex-hooks.json", variable: "PLUGIN_ROOT" },
];
const BROKEN = /hook is broken/;
const SHELL = { tool_name: "Bash", tool_input: { command: "git push origin feature" } };
const LISTING = { tool_name: "Bash", tool_input: { command: "ls" } };
const RESULT = { stdout: "hello", stderr: "", interrupted: false };

let product;
let account;
let roots;
const controls = new Map();

const patchOf = (path) => `*** Begin Patch\n*** Update File: ${path}\n@@\n-x\n+y\n*** End Patch`;

function requestsOf({ client, file, variable }) {
  const sentinel = join(account.account, ".calmer.configured");
  const fileCall = client === "codex" ? { tool_name: "apply_patch", tool_input: { command: patchOf(sentinel) } } : { tool_name: "Write", tool_input: { file_path: sentinel, content: "x" } };
  const inputs = [
    ["SessionStart", { source: "startup" }],
    ["PreToolUse", SHELL],
    ["PreToolUse", fileCall],
    ["PostToolUse", { ...LISTING, tool_response: RESULT }],
    ["PostToolUseFailure", { ...LISTING, error: "boom" }],
  ];
  return inputs.map(([event, input]) => ({ client, file, variable, event, input }));
}

before(() => {
  product = copyProduct();
  account = makeAccount(product.root);
  pointAtAccount(product.plugin, account.account);
  roots = makeRoots(product);
});
after(() => product.drop());

const hooksOf = (file) => JSON.parse(readFileSync(join(product.plugin, "hooks", file), "utf8")).hooks;
const has = (name) => stamp(account.state, name) !== null;

function outcome({ client, file, variable, event, input }, label) {
  for (const name of [`hook-pre.${client}`, `hook-post.${client}`, `hook-failed.${client}`]) rmSync(join(account.state, name), { force: true });
  const payload = JSON.stringify({ session_id: "s", cwd: product.root, hook_event_name: event, ...input });
  const env = { PATH: process.env.PATH, [variable]: roots.get(label) };
  const result = spawnSync("sh", ["-c", hooksOf(file)[event][0].hooks[0].command], { input: payload, encoding: "utf8", env, timeout: HANG_GUARD_MS });
  return { status: result.status, stdout: result.stdout, allowed: has(`hook-pre.${client}`), recorded: has(`hook-post.${client}`), failed: has(`hook-failed.${client}`) };
}

function answered(found, event) {
  if (found.failed || BROKEN.test(found.stdout)) return false;
  if (event === "PreToolUse") return found.allowed || found.stdout !== "";
  return event === "SessionStart" || found.recorded;
}

function controlOf(request) {
  const key = `${request.client}:${request.event}:${request.input.tool_name}`;
  if (!controls.has(key)) controls.set(key, outcome(request, REAL));
  return controls.get(key);
}

for (const entry of CLIENTS) {
  test(`${entry.client} has a case for every event of its hooks file`, () => {
    const events = new Set(requestsOf(entry).map((request) => request.event));
    assert.deepEqual(Object.keys(hooksOf(entry.file)).filter((event) => !events.has(event)), []);
  });
  for (const label of OTHER_LABELS) {
    test(`${entry.client} answers every event of its hooks file when the plugin root is ${label}`, () => {
      for (const request of requestsOf(entry).filter(({ event }) => hooksOf(entry.file)[event] !== undefined)) {
        const expected = controlOf(request);
        assert.equal(answered(expected, request.event), true, `the control on ${REAL}: ${request.event}`);
        assert.deepEqual(outcome(request, label), expected, `${request.event} ${request.input.tool_name ?? ""}`);
      }
    });
  }
}
