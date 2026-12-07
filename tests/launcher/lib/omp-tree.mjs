import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

const REPO = new URL("../../../", import.meta.url).pathname;
const PLUGIN = join(REPO, "plugins/calmer");
const FIXTURES = join(REPO, "tests/fixtures/launcher/omp");
const SCRIPTS = "skills/calmer/scripts";
const SHARD = '{"forbidden":["git push --force"],"secret":"SECRET-TOKEN-1234"}';

export function makeTree(t, { shard = SHARD, stage1 = true } = {}) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "omp-tree-")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(join(PLUGIN, "omp"), join(dir, "omp"), { recursive: true });
  mkdirSync(join(dir, "commands"));
  cpSync(join(PLUGIN, "commands/omp.json"), join(dir, "commands/omp.json"));
  for (const file of ["core/paths.mjs", "core/work-key.mjs", "core/launcher-contract.mjs", "core/leases/holder.mjs", "clients/answer.mjs"]) {
    mkdirSync(dirname(join(dir, SCRIPTS, file)), { recursive: true });
    cpSync(join(PLUGIN, SCRIPTS, file), join(dir, SCRIPTS, file));
  }
  cpSync(join(FIXTURES, "hook.mjs"), join(dir, SCRIPTS, "clients/hook.mjs"));
  writeFileSync(join(dir, SCRIPTS, "clients/shard.json"), shard);
  if (stage1) cpSync(join(FIXTURES, "stage1.mjs"), join(dir, "omp/stage1.generated.mjs"));
  return { dir, url: (path) => pathToFileURL(join(dir, path)).href, remove: () => rmSync(dir, { recursive: true, force: true }) };
}

export function makeAccount(t) {
  const account = realpathSync(mkdtempSync(join(tmpdir(), "omp-account-")));
  t.after(() => rmSync(account, { recursive: true, force: true }));
  const home = join(account, ".calmer");
  mkdirSync(join(home, "state"), { recursive: true });
  writeFileSync(join(account, ".calmer.configured"), `${home}\n`);
  return { account, home, state: join(home, "state") };
}

export function fakePi() {
  const handlers = {};
  const sent = [];
  const commands = {};
  const userMessages = [];
  return {
    handlers,
    sent,
    on: (name, handler) => {
      (handlers[name] ??= []).push(handler);
    },
    sendMessage: (message, options) => sent.push({ message, options }),
    commands,
    userMessages,
    registerCommand: (name, options) => {
      commands[name] = options;
    },
    sendUserMessage: (text) => userMessages.push(text),
  };
}

export const fakeCtx = (extra = {}) => ({ cwd: "/work/proj", hasUI: false, sessionManager: { getSessionId: () => "s-1" }, ...extra });
export const bashCall = (command, id = "c1") => ({ type: "tool_call", toolName: "bash", toolCallId: id, input: { command } });
export const textResult = (text, extra = {}) => ({ type: "tool_result", toolName: "bash", toolCallId: "r1", input: {}, content: [{ type: "text", text }], details: { exitCode: 0 }, isError: false, ...extra });
