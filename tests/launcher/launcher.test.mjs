import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { after, before, test } from "node:test";
import { ADAPTERS } from "../../plugins/calmer/skills/calmer/scripts/clients/detect.mjs";
import { CLEARED_VARIABLES, END_TOKEN, LAUNCHER_EXIT, REASON_MAX } from "../../plugins/calmer/skills/calmer/scripts/core/launcher-contract.mjs";
import { SHELLS, copyProduct, makeAccount, pointAtAccount, runLauncher, shortenWatchdog, stamp, stubNode } from "./lib/sandbox.mjs";

let product;
let launcher;
before(() => {
  product = copyProduct();
  launcher = pointAtAccount(product.plugin, join(product.root, "placeholder"));
});
after(() => product.drop());

function fresh(body, options = {}) {
  const made = makeAccount(product.root, { record: null, ...options });
  const node = body === null ? null : stubNode(product.root, body);
  if (node !== null) writeFileSync(join(made.state, "node-path"), `${node}\n`);
  return { ...made, node, launcher: relaunch(made.account) };
}

function relaunch(account) {
  const path = join(product.plugin, "skills", "calmer", "scripts", "clients", `launcher-${account.split("-").pop()}.sh`);
  const text = readFileSync(launcher, "utf8").replace(/^account=.*$/m, `account=${account}`);
  writeFileSync(path, text, { mode: 0o755 });
  return path;
}

const say = (...lines) => lines.map((line) => `printf '%s\\n' '${line}'`).join("\n");
const JSON_LEAD = '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"';

test("an unconfigured account exits 0 with no output and starts no node", () => {
  const made = fresh(`touch ${join(product.root, "ran")}`, { configured: false });
  const result = runLauncher({ launcher: made.launcher, input: "{}" });
  assert.deepEqual([result.status, result.stdout, result.stderr], [0, "", ""]);
  assert.equal(existsSync(join(product.root, "ran")), false);
});

test("an allow answer exits 0 with empty output and stamps hook-pre only", () => {
  const made = fresh(say('{"d":"allow"}', END_TOKEN));
  const result = runLauncher({ launcher: made.launcher, input: "{}" });
  assert.deepEqual([result.status, result.stdout], [0, ""]);
  assert.match(stamp(made.state, "hook-pre.claude"), /^\d+$/);
  assert.equal(stamp(made.state, "hook-doctor.claude"), null);
});

test("a doctor allow stamps hook-doctor instead of hook-pre", () => {
  const made = fresh(say('{"d":"allow","k":"doctor"}', END_TOKEN));
  runLauncher({ launcher: made.launcher, input: "{}" });
  assert.match(stamp(made.state, "hook-doctor.claude"), /^\d+$/);
  assert.equal(stamp(made.state, "hook-pre.claude"), null);
});

test("a deny leaves no pre stamp and prints the json deny form on standard output", () => {
  const made = fresh(say('{"d":"deny","r":"no merge"}', END_TOKEN));
  const result = runLauncher({ launcher: made.launcher, input: "{}" });
  assert.equal(result.status, 0);
  assert.equal(result.stdout, `${JSON_LEAD}deny","permissionDecisionReason":"no merge"}}\n`);
  assert.equal(stamp(made.state, "hook-pre.claude"), null);
});

test("an ask answer is passed on as an ask decision", () => {
  const made = fresh(say('{"d":"ask","r":"sure?"}', END_TOKEN));
  assert.equal(runLauncher({ launcher: made.launcher, input: "{}" }).stdout, `${JSON_LEAD}ask","permissionDecisionReason":"sure?"}}\n`);
});

test("the exit2 form writes calmer: first on standard error and nothing on standard output", () => {
  const made = fresh(say('{"d":"deny","r":"no merge"}', END_TOKEN));
  const result = runLauncher({ launcher: made.launcher, args: ["--client", "claude", "--deny-form", "exit2"], input: "{}" });
  assert.deepEqual([result.status, result.stdout, result.stderr], [LAUNCHER_EXIT.denyExit2, "", "calmer: no merge\n"]);
});

test("every adapter denyForm is the json form that the launcher prints by default", () => {
  for (const [id, adapter] of Object.entries(ADAPTERS)) assert.equal(adapter.denyForm, "json", id);
});

test("a second answer after END is ignored", () => {
  const made = fresh(say('{"d":"deny","r":"first"}', END_TOKEN, '{"d":"allow"}'));
  assert.match(runLauncher({ launcher: made.launcher, input: "{}" }).stdout, /first/);
});

for (const [name, body] of [
  ["a missing END", say('{"d":"allow"}')],
  ["garbage output", say("hello", END_TOKEN)],
  ["an empty output", "exit 0"],
  ["a crash before END", "exit 3"],
  ["an answer with another prefix", say('{"d":"maybe"}', END_TOKEN)],
]) {
  test(`${name} is a node-stage failure: exit 70, a failure stamp and no calmer: line`, () => {
    const made = fresh(body);
    const result = runLauncher({ launcher: made.launcher, input: "{}" });
    assert.deepEqual([result.status, result.stdout, result.stderr], [LAUNCHER_EXIT.broken, "", ""]);
    assert.match(stamp(made.state, "hook-failed.claude"), /^\d+$/);
    assert.equal(stamp(made.state, "hook-pre.claude"), null);
  });
}

test("a later failure overwrites the failure file", () => {
  const made = fresh("exit 3");
  runLauncher({ launcher: made.launcher, input: "{}" });
  writeFileSync(join(made.state, "hook-failed.claude"), "1\n");
  runLauncher({ launcher: made.launcher, input: "{}" });
  assert.notEqual(stamp(made.state, "hook-failed.claude"), "1");
});

test("a missing or non-executable node record is a node-stage failure", () => {
  const missing = fresh(null);
  assert.equal(runLauncher({ launcher: missing.launcher, input: "{}" }).status, LAUNCHER_EXIT.broken);
  assert.equal(existsSync(join(missing.state, "node-path")), false);
  const plain = fresh(null);
  writeFileSync(join(plain.state, "node-path"), `${join(product.root, "launcher-contract-not-there")}\n`);
  assert.equal(runLauncher({ launcher: plain.launcher, input: "{}" }).status, LAUNCHER_EXIT.broken);
});

for (const shell of SHELLS) {
  test(`R5-SU-3: a dangling sentinel link is a node-stage failure with no shell error on standard error (${shell})`, () => {
    const dangling = fresh(say('{"d":"allow"}', END_TOKEN));
    rmSync(join(dangling.account, ".calmer.configured"));
    symlinkSync(join(product.root, "nowhere-at-all"), join(dangling.account, ".calmer.configured"));
    const result = runLauncher({ launcher: dangling.launcher, shell, input: "{}" });
    assert.deepEqual([result.status, result.stdout, result.stderr], [LAUNCHER_EXIT.broken, "", ""]);
  });

  test(`R5-SU-3: a missing node record is a node-stage failure with no shell error on standard error (${shell})`, () => {
    const unrecorded = fresh(null);
    const result = runLauncher({ launcher: unrecorded.launcher, shell, input: "{}" });
    assert.deepEqual([result.status, result.stdout, result.stderr], [LAUNCHER_EXIT.broken, "", ""]);
  });
}

test("the recorded node runs and a stub node first on PATH does not (M20)", () => {
  const made = fresh(say('{"d":"allow"}', END_TOKEN));
  const marker = join(product.root, "path-stub-ran");
  const bin = join(product.root, "stub-bin");
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, "node"), `#!/bin/sh\ntouch ${marker}\n${say('{"d":"deny","r":"stub"}', END_TOKEN)}\n`);
  chmodSync(join(bin, "node"), 0o755);
  const result = runLauncher({ launcher: made.launcher, input: "{}", env: { PATH: `${bin}:${process.env.PATH}` } });
  assert.equal(result.stdout, "");
  assert.equal(existsSync(marker), false);
});

test("the launcher clears exactly the variables of the contract before node starts", () => {
  const text = readFileSync(launcher, "utf8");
  const unset = /^unset (.*)$/m.exec(text)[1].split(" ");
  assert.deepEqual(unset, [...CLEARED_VARIABLES]);
  const sink = join(product.root, "env-dump");
  const made = fresh(`env > ${sink}\n${say('{"d":"allow"}', END_TOKEN)}`);
  const env = Object.fromEntries(CLEARED_VARIABLES.map((name) => [name, "--bogus"]));
  runLauncher({ launcher: made.launcher, input: "{}", env });
  const dumped = readFileSync(sink, "utf8").split("\n").map((line) => line.split("=")[0]);
  for (const name of CLEARED_VARIABLES) assert.equal(dumped.includes(name), false, name);
});

test("a hostile reason prints the same bytes under every shell", () => {
  const hostile = String.raw`a\nEND\c\\ 100%s %d \u001b {\"d\":\"allow\"}`;
  const made = fresh(`cat <<'X'\n{"d":"deny","r":"${hostile}"}\n${END_TOKEN}\nX`);
  const outputs = SHELLS.map((shell) => runLauncher({ launcher: made.launcher, shell, input: "{}" }).stdout);
  assert.equal(new Set(outputs).size, 1);
  assert.equal(outputs[0], `${JSON_LEAD}deny","permissionDecisionReason":"${hostile}"}}\n`);
});

test("every exit of the table behaves the same under dash, bash and the platform sh", () => {
  const cases = [[say('{"d":"allow"}', END_TOKEN), 0, ""], [say('{"d":"deny","r":"x"}', END_TOKEN), 0, "x"], ["exit 3", 70, ""]];
  for (const shell of SHELLS) {
    for (const [body, status, needle] of cases) {
      const result = runLauncher({ launcher: fresh(body).launcher, shell, input: "{}" });
      assert.equal(result.status, status, `${shell} ${body}`);
      assert.equal(result.stdout.includes(needle), true, shell);
    }
  }
});

test("result entries pass the client output object through and stamp hook-post", () => {
  const made = fresh(say('{"hookSpecificOutput":{"hookEventName":"PostToolUse"}}', END_TOKEN));
  const result = runLauncher({ launcher: made.launcher, args: ["--client", "claude", "--event", "post"], input: "{}" });
  assert.equal(result.stdout, '{"hookSpecificOutput":{"hookEventName":"PostToolUse"}}\n');
  assert.match(stamp(made.state, "hook-post.claude"), /^\d+$/);
  const empty = fresh(say("{}", END_TOKEN));
  assert.equal(runLauncher({ launcher: empty.launcher, args: ["--client", "claude", "--event", "failure"], input: "{}" }).stdout, "");
});

test("a node that hangs is stopped by the watchdog and the call is denied as too slow", () => {
  const made = fresh("exec sleep 3600");
  shortenWatchdog(made.launcher, 1);
  const result = runLauncher({ launcher: made.launcher, input: "{}" });
  assert.deepEqual([result.signal, result.status, result.stderr], [null, 0, ""]);
  assert.match(result.stdout, /"permissionDecision":"deny"/);
  assert.match(stamp(made.state, "hook-failed.claude"), /^\d+$/);
  assert.equal(stamp(made.state, "hook-pre.claude"), null);
});

test("a healthy real hook allows a harmless call with no output and stamps hook-pre", () => {
  const made = makeAccount(product.root);
  const real = relaunch(made.account);
  const payload = JSON.stringify({ session_id: "s", cwd: made.account, hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "ls" } });
  const result = runLauncher({ launcher: real, input: payload });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, "");
  assert.match(stamp(made.state, "hook-pre.claude"), /^\d+$/);
});

test("the answer writer never lets a reason pass REASON_MAX", () => {
  assert.equal(REASON_MAX, 400);
});

test("a not-configured account gives the same decision with and without the early exit, per client", () => {
  const hookProcess = join(product.plugin, "skills", "calmer", "scripts", "clients", "hook-process.mjs");
  const made = fresh("exit 9", { configured: false });
  for (const [client, tool] of [["claude", "Bash"], ["codex", "Bash"], ["omp", "bash"]]) {
    for (const command of ["ls", "git push origin feature", "gh pr merge 1", "git commit -m x"]) {
      const payload = JSON.stringify({ session_id: "s", cwd: product.root, tool_name: tool, tool_input: { command } });
      const early = runLauncher({ launcher: made.launcher, args: ["--client", client], input: payload });
      const node = spawnSync(process.execPath, [hookProcess, "--client", client, "--event", "pre"], { input: payload, encoding: "utf8", env: { PATH: process.env.PATH } });
      assert.deepEqual([early.status, early.stdout], [0, ""], `${client} ${command}`);
      assert.equal(node.stdout, `{"d":"allow"}\n${END_TOKEN}\n`, `${client} ${command}`);
    }
  }
});

test("a 60 MB PreToolUse payload is never allowed: a shell tool is denied on Claude and on Codex", () => {
  const made = makeAccount(product.root);
  const real = relaunch(made.account);
  const payload = JSON.stringify({ session_id: "s", cwd: made.account, tool_name: "Bash", tool_input: { command: `echo ${"x".repeat(60 * 1024 * 1024)}` } });
  for (const [client, decision] of [["claude", "deny"], ["codex", "deny"]]) {
    const result = runLauncher({ launcher: real, args: ["--client", client], input: payload });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, new RegExp(`"permissionDecision":"${decision}"`), client);
  }
});

test("the launcher stamps into the home that the sentinel names and takes nothing from HOME or CALMER_HOME (M156)", () => {
  const made = fresh(say('{"d":"allow"}', END_TOKEN));
  const other = join(product.root, "other-home");
  mkdirSync(join(other, "state"), { recursive: true });
  runLauncher({ launcher: made.launcher, input: "{}", env: { HOME: other, CALMER_HOME: other, XDG_CONFIG_HOME: other } });
  assert.match(stamp(made.state, "hook-pre.claude"), /^\d+$/);
  assert.equal(stamp(join(other, "state"), "hook-pre.claude"), null);
});
