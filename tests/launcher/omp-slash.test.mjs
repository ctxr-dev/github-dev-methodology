import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { bashCall, fakeCtx, fakePi, makeTree } from "./lib/omp-tree.mjs";

const TABLE = JSON.parse(readFileSync(new URL("../../plugins/calmer/commands/omp.json", import.meta.url), "utf8"));
const NUMBERED = "There is no form dialog in this session: put the questions as a numbered list and mark the safe default of each.";
const stageTwo = async () => ({ toolCall: () => undefined, toolResult: () => undefined, sessionStart: async () => undefined, input: () => undefined });

async function boot(t, { pi = fakePi(), options = {} } = {}) {
  const tree = makeTree(t);
  const { createExtension } = await import(tree.url("omp/extension.js"));
  await createExtension({ loadStageTwo: stageTwo, ...options })(pi);
  return { pi, tree };
}

const uiWith = (formDialog, extra = {}) => fakeCtx({ hasUI: true, ui: { formDialog, notify: (message) => extra.notices?.push(message) } });
const entryOf = (name) => TABLE.commands.find((command) => command.name === name);

test("every entry of the generated table is registered as calmer-<cmd> with its description", async (t) => {
  const { pi } = await boot(t);
  assert.deepEqual(Object.keys(pi.commands), TABLE.commands.map((command) => command.name));
  for (const command of TABLE.commands) {
    assert.match(command.name, /^calmer-[a-z]+$/);
    assert.equal(pi.commands[command.name].description, command.description);
    assert.equal(typeof pi.commands[command.name].handler, "function");
  }
  assert.ok(Object.hasOwn(pi.commands, "calmer-split") && Object.hasOwn(pi.commands, "calmer-contribute"));
});

test("a handler sends the entry's prompt with every {args} replaced by what was typed", async (t) => {
  const { pi } = await boot(t);
  await pi.commands["calmer-status"].handler("--json", fakeCtx());
  assert.deepEqual(pi.userMessages, [entryOf("calmer-status").prompt.replaceAll("{args}", "--json")]);
  assert.ok(pi.userMessages[0].includes("Run `calmer status --json`."));
  assert.ok(!pi.userMessages[0].includes("{args}"));
});

test("typed text is data: dollar patterns stay literal and no token is left when nothing was typed", async (t) => {
  const { pi } = await boot(t);
  await pi.commands["calmer-config"].handler("explain $& $1 {args}", fakeCtx());
  assert.ok(pi.userMessages[0].includes("Run `calmer config explain $& $1 {args}`"));
  await pi.commands["calmer-doctor"].handler(undefined, fakeCtx());
  assert.ok(pi.userMessages[1].includes("Run `calmer doctor `."));
  assert.ok(!pi.userMessages[1].includes("{args}"));
});

test("init opens the form dialog behind ctx.hasUI and carries the chosen layer into the prompt", async (t) => {
  const { pi } = await boot(t);
  const asked = [];
  const ctx = uiWith(async (form) => (asked.push(form), { data: { layer: "org" } }));
  await pi.commands["calmer-init"].handler("", ctx);
  assert.equal(asked.length, 1);
  assert.equal(asked[0].title, "Calmer init");
  assert.deepEqual(asked[0].fields[0].options, ["global", "org", "repo"]);
  assert.equal(asked[0].fields[0].default, "repo");
  assert.ok(pi.userMessages[0].includes("What they typed: --layer org"));
  assert.ok(!pi.userMessages[0].includes(NUMBERED));
});

test("init keeps a layer the user already typed and an empty answer adds no flag", async (t) => {
  const { pi } = await boot(t);
  await pi.commands["calmer-init"].handler("--layer global", uiWith(async () => ({ data: { layer: "repo" } })));
  assert.ok(pi.userMessages[0].includes("What they typed: --layer global\n"));
  await pi.commands["calmer-init"].handler("", uiWith(async () => ({ data: {} })));
  assert.ok(pi.userMessages[1].includes("What they typed: \n"));
});

test("a cancelled init dialog sends nothing and says so", async (t) => {
  const { pi } = await boot(t);
  const notices = [];
  await pi.commands["calmer-init"].handler("", uiWith(async () => null, { notices }));
  assert.deepEqual(pi.userMessages, []);
  assert.deepEqual(notices, ["calmer-init was cancelled"]);
});

test("init without a UI, without formDialog or with a failing dialog falls back to the prompt with a numbered list", async (t) => {
  const { pi } = await boot(t);
  const asked = [];
  const noUi = fakeCtx({ hasUI: false, ui: { formDialog: async () => asked.push("x") } });
  const noDialog = fakeCtx({ hasUI: true, ui: {} });
  const failing = uiWith(async () => { throw new Error("dialog closed"); });
  for (const ctx of [noUi, noDialog, failing]) await pi.commands["calmer-init"].handler("", ctx);
  assert.deepEqual(asked, []);
  assert.equal(pi.userMessages.length, 3);
  for (const message of pi.userMessages) assert.ok(message.startsWith(entryOf("calmer-init").prompt.replace("{args}", "")) && message.endsWith(NUMBERED), message);
});

test("a command without a dialog never opens one, with or without a UI", async (t) => {
  const { pi } = await boot(t);
  const asked = [];
  await pi.commands["calmer-work"].handler("ABC-1", uiWith(async () => asked.push("x")));
  assert.deepEqual(asked, []);
  assert.ok(!pi.userMessages[0].includes(NUMBERED));
});

test("a missing table or a client without registerCommand leaves the hooks untouched and raises nothing", async (t) => {
  const missing = await boot(t, { options: { commandsUrl: new URL("file:///no/such/omp.json") } });
  assert.deepEqual(missing.pi.commands, {});
  assert.equal(missing.pi.handlers.tool_call.length, 1);
  const pi = fakePi();
  delete pi.registerCommand;
  const bare = await boot(t, { pi });
  assert.equal(bare.pi.handlers.tool_call.length, 1);
  assert.equal(await bare.pi.handlers.tool_call[0](bashCall("ls")), undefined);
});

test("the table the extension reads is the one in the plugin, copied unchanged into the test tree", async (t) => {
  const { tree } = await boot(t);
  assert.equal(readFileSync(join(tree.dir, "commands/omp.json"), "utf8"), readFileSync(new URL("../../plugins/calmer/commands/omp.json", import.meta.url), "utf8"));
});
