import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { runHook } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { sentinelPath } from "../../plugins/calmer/skills/calmer/scripts/core/paths.mjs";
import { hookWorld } from "../launcher/lib/hook-world.mjs";
import { masker } from "../launcher/lib/secret-env.mjs";

const CLIENTS = [
  { client: "claude", shell: "Bash", file: "Write", answer: "ask", options: {} },
  { client: "codex", shell: "Bash", file: "apply_patch", answer: "deny", options: {} },
  { client: "omp", shell: "bash", file: "write", answer: "ask", options: { has_ui: true } },
];

const fileInput = (client, path) => {
  if (client === "claude") return { file_path: path, content: "x\n" };
  if (client === "codex") return { command: `*** Begin Patch\n*** Add File: ${path}\n+x\n*** End Patch\n` };
  return { path, content: "x\n" };
};

const callOf = ({ client, shell, file, options }, cwd, how, target) => ({
  session_id: `sess-${client}`,
  cwd,
  permission_mode: client === "codex" ? "bypassPermissions" : "default",
  hook_event_name: "PreToolUse",
  tool_name: how === "shell" ? shell : file,
  tool_input: how === "shell" ? { command: `echo x | tee ${target}` } : fileInput(client, target),
  tool_use_id: "call-1",
  ...options,
});

async function world(t) {
  const base = await hookWorld(t);
  const account = join(dirname(base.env.home), "account");
  mkdirSync(dirname(sentinelPath(account)), { recursive: true });
  writeFileSync(sentinelPath(account), `${base.env.home}\n`);
  return { ...base, account };
}

async function answers(w, spec, env, target, cwd = w.main) {
  const { env: fence } = w;
  const ports = { account: w.account, home: fence.home, exec: fence.exec, now: () => fence.clock.now, deadlineMs: 600_000, script: "/p/scripts/calmer.mjs", masker };
  const found = [];
  for (const how of ["shell", "file"]) found.push({ how, got: await runHook({ client: spec.client, event: "PreToolUse", payload: callOf(spec, cwd, how, target), env, ports }) });
  return found;
}

async function assertAll(w, env, target, wanted, cwd) {
  for (const spec of CLIENTS) {
    for (const { how, got } of await answers(w, spec, env, target, cwd)) assert.equal(got.d, wanted(spec), `${spec.client} ${how} ${target}: ${got.r}`);
  }
}

const asks = (spec) => spec.answer;
const allows = () => "allow";

test("R3-AU3 F7: with XDG_CONFIG_HOME set, a write to the gh or fish folder there asks on every client, by a shell write and by a file tool", async (t) => {
  const w = await world(t);
  const env = { XDG_CONFIG_HOME: join(w.account, "xc") };
  for (const name of ["gh/hosts.yml", "gh/config.yml", "fish/config.fish", "fish/conf.d/a.fish", "git/config", "git/attributes", "git/ignore", "git/hooks/pre-commit"]) await assertAll(w, env, join(w.account, "xc", name), asks);
  for (const name of ["gh-notes.txt", "other/a.fish", "git-notes.txt"]) await assertAll(w, env, join(w.account, "xc", name), allows);
});

test("R3-AU3 F7: the default folders still ask when XDG_CONFIG_HOME names another place", async (t) => {
  const w = await world(t);
  const env = { XDG_CONFIG_HOME: join(w.account, "xc") };
  for (const name of [".config/gh/hosts.yml", ".config/fish/config.fish"]) await assertAll(w, env, join(w.account, name), asks);
});

test("R3-AU3 F7: with a relative XDG_CONFIG_HOME, a write below the session folder and below the account folder asks on every client", async (t) => {
  const w = await world(t);
  const env = { XDG_CONFIG_HOME: "xc" };
  for (const name of ["gh/hosts.yml", "fish/config.fish"]) {
    await assertAll(w, env, join(w.main, "xc", name), asks, w.main);
    await assertAll(w, env, join(w.account, "xc", name), asks, w.main);
  }
  await assertAll(w, env, join(w.account, "work", "gh", "hosts.yml"), allows, w.main);
});

test("R3-AU3 F7: with no XDG_CONFIG_HOME a write below a folder named xc passes", async (t) => {
  const w = await world(t);
  await assertAll(w, {}, join(w.account, "xc", "gh", "hosts.yml"), allows);
});

test("R3-AU3 F8: with XDG_STATE_HOME set, a write to the OMP memories there asks on every client, with a profile too", async (t) => {
  const w = await world(t);
  const env = { XDG_STATE_HOME: join(w.account, "xs"), OMP_PROFILE: "work" };
  for (const name of ["omp/memories/global/memory_summary.md", "omp/profiles/work/memories/MEMORY.md"]) await assertAll(w, env, join(w.account, "xs", name), asks);
  for (const name of ["omp/notes.txt", "other/memories/a.md"]) await assertAll(w, env, join(w.account, "xs", name), allows);
});
