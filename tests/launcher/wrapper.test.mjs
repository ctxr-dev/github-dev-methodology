import assert from "node:assert/strict";
import { chmodSync, readFileSync, rmSync, truncateSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { spawnSync } from "node:child_process";
import { BROKEN_REASON, TOO_LARGE_REASON } from "../tools/gen/hook-wiring.mjs";
import { HANG_GUARD_MS, SHELLS, copyProduct, makeAccount, pointAtAccount } from "./lib/sandbox.mjs";

const OUTER = ["sh", "bash", "dash", "zsh"].filter((name) => name === "sh" || SHELLS.includes(name) || spawnSync("sh", ["-c", `command -v ${name}`]).status === 0);
const CLIENTS = [["claude", "hooks.json", "CLAUDE_PLUGIN_ROOT"], ["codex", "codex-hooks.json", "PLUGIN_ROOT"]];
const JSON_LEAD = '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"';

let product;
before(() => {
  product = copyProduct();
  pointAtAccount(product.plugin, product.root);
});
after(() => product.drop());

const scripts = () => join(product.plugin, "skills", "calmer", "scripts", "clients");
const commandOf = (file) => JSON.parse(readFileSync(join(product.plugin, "hooks", file), "utf8")).hooks.PreToolUse[0].hooks[0].command;
const payload = (command, tool = "Bash") => JSON.stringify({ session_id: "s", cwd: "/tmp", hook_event_name: "PreToolUse", tool_name: tool, tool_input: tool === "Bash" ? { command } : { file_path: "/tmp/x", content: command } });

function wrap({ file, variable, shell = "sh", input, account }) {
  const env = { PATH: process.env.PATH, [variable]: product.plugin };
  const result = spawnSync(shell, ["-c", commandOf(file)], { input, encoding: "utf8", env, timeout: HANG_GUARD_MS, maxBuffer: 1 << 26 });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr, error: result.error };
}

function breakLauncher(kind) {
  const launcher = join(scripts(), "launcher.sh");
  const original = readFileSync(launcher, "utf8");
  if (kind === "missing") rmSync(launcher);
  if (kind === "not-executable") chmodSync(launcher, 0o644);
  if (kind === "truncated") truncateSync(launcher, 120);
  if (kind === "syntax-error") writeFileSync(launcher, "#!/bin/sh\nif then fi (\n");
  return () => {
    writeFileSync(launcher, original);
    chmodSync(launcher, 0o755);
  };
}

for (const [client, file, variable] of CLIENTS) {
  for (const outer of OUTER) {
    const run = (input) => wrap({ file, variable, shell: outer, input });
    for (const kind of ["missing", "not-executable", "truncated", "syntax-error"]) {
      test(`${client} under ${outer}: a launcher that is ${kind} denies only the fallback list`, () => {
        const restore = breakLauncher(kind);
        try {
          for (const ordinary of ["ls", "git status", "npm test"]) assert.deepEqual([run(payload(ordinary)).status, run(payload(ordinary)).stdout], [0, ""], ordinary);
          const denied = run(payload("git push origin feature"));
          assert.equal(denied.status, 0);
          assert.equal(denied.stdout, `${JSON_LEAD}${BROKEN_REASON.replaceAll("'", "\\u0027")}"}}\n`);
        } finally {
          restore();
        }
      });
    }
  }

  test(`${client}: mid-word quotes, backslashes and unicode escapes still match the list`, () => {
    const restore = breakLauncher("missing");
    try {
      const forms = ['g""h pr m""erge 1', "g\\h pr merge 1", String.raw`\u0067h pr merge 1`, "gh pr merge $(echo 1)", "git push origin feature", "echo x >> ~/.zshenv", "rm -rf ~/.calmer/state/node-path", "eval $(echo hi)"];
      for (const command of forms) assert.match(wrap({ file, variable, input: JSON.stringify({ tool_name: "Bash", tool_input: { command } }) }).stdout, /hook is broken/, command);
      assert.equal(wrap({ file, variable, input: payload("cat ~/.zshenv") }).stdout, "");
    } finally {
      restore();
    }
  });

  test(`${client}: an over-cap shell payload is denied while broken and an over-cap Edit passes`, () => {
    const restore = breakLauncher("missing");
    try {
      const big = "x".repeat(2 * 1024 * 1024);
      const shell = wrap({ file, variable, input: payload(`echo ${big}`) });
      assert.equal(shell.stdout, `${JSON_LEAD}${TOO_LARGE_REASON.replaceAll("'", "\\u0027")}"}}\n`);
      const edit = wrap({ file, variable, input: payload(big, "Edit") });
      assert.deepEqual([edit.status, edit.stdout], [0, ""]);
    } finally {
      restore();
    }
  });

  test(`${client}: a 60 MB payload is read to the end before the wrapper exits`, () => {
    const restore = breakLauncher("missing");
    try {
      const huge = payload(`echo ${"x".repeat(60 * 1024 * 1024)}`);
      const result = wrap({ file, variable, input: huge });
      assert.equal(result.error, undefined);
      assert.match(result.stdout, /too large to check/);
    } finally {
      restore();
    }
  });
}

test("the wiring runs from the expanded plugin root: a merge is denied, then a deleted script denies only the list", () => {
  makeAccount(product.root, { configured: false });
  const home = join(product.root, ".calmer");
  const made = makeAccount(product.root);
  writeFileSync(join(product.root, ".calmer.configured"), `${made.home}\n`);
  writeFileSync(join(made.home, "config.json"), JSON.stringify({ v: 2, scope: "global", set: { "permissions.merge": "never" } }));
  writeFileSync(join(product.root, ".calmer.configured"), `${made.home}\n`);
  const merge = wrap({ file: "hooks.json", variable: "CLAUDE_PLUGIN_ROOT", input: payload("gh pr merge 1") });
  assert.equal(merge.status, 0, merge.stderr);
  assert.match(merge.stdout, /"permissionDecision":"deny"/);
  assert.equal(merge.stdout.includes("hook is broken"), false, merge.stdout);
  rmSync(join(scripts(), "launcher.sh"));
  assert.deepEqual([wrap({ file: "hooks.json", variable: "CLAUDE_PLUGIN_ROOT", input: payload("ls") }).stdout], [""]);
  assert.match(wrap({ file: "hooks.json", variable: "CLAUDE_PLUGIN_ROOT", input: payload("git push origin feature") }).stdout, /hook is broken/);
  void home;
});
