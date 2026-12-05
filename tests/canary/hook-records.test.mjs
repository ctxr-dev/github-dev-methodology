import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { branchFragmentsOf, branchWithC1Byte, entriesOf, fragmentsOf, inputFor, leaksIn, makeCanary, makeRepo, openWorld, readTree, runEntry } from "./hook-world.mjs";

const CLIENTS = [
  { client: "claude", file: "hooks.json", variable: "CLAUDE_PLUGIN_ROOT" },
  { client: "codex", file: "codex-hooks.json", variable: "PLUGIN_ROOT" },
];
const MASKED = /\*{4}\.\.\.\(\d+\)/;

const canary = makeCanary();
const branch = branchWithC1Byte();
const fragments = { ...fragmentsOf(canary), ...branchFragmentsOf(branch) };

const world = {};

before(async () => {
  world.hooks = await openWorld({ setUp: false, makeCwd: () => makeRepo({ canary, branch }) });
});

after(() => world.hooks.close());

const stateFile = (...parts) => join(world.hooks.account.state, ...parts);
const blockNames = () => (existsSync(stateFile("scan", "block")) ? readdirSync(stateFile("scan", "block")) : []);

function runPreToolUse({ file, variable, input }) {
  const entry = entriesOf(world.hooks.product.plugin, file).find((found) => found.event === "PreToolUse");
  return runEntry({ command: entry.command, variable, plugin: world.hooks.product.plugin, input, env: { CANARY: canary } });
}

for (const { client, file, variable } of CLIENTS) {
  test(`${client} PreToolUse: a stopped push writes one block record that holds the masked line and no part of the canary`, () => {
    const known = blockNames();
    const input = inputFor({ event: "PreToolUse", cwd: world.hooks.cwd.work, canary, command: `git push origin ${branch}` });
    const { stdout, stderr } = runPreToolUse({ file, variable, input });
    assert.equal(JSON.parse(stdout).hookSpecificOutput.permissionDecision, "deny");
    const written = blockNames().filter((name) => !known.includes(name));
    assert.equal(written.length, 1, stdout);
    const record = readFileSync(stateFile("scan", "block", written[0]), "utf8");
    assert.match(JSON.parse(record).preview, MASKED);
    assert.deepEqual(leaksIn([stdout, stderr, record].join("\n"), fragments), []);
  });

  test(`${client} PreToolUse: an input that cannot be read leaves a failure file and no output that holds the canary`, () => {
    rmSync(stateFile(`hook-failed.${client}`), { force: true });
    const input = `{"cwd":"${world.hooks.cwd.work}","tool_input":{"command":"curl -H 'Authorization: Bearer ${canary}' https://example.com/api"`;
    const { stdout, stderr } = runPreToolUse({ file, variable, input });
    assert.equal(existsSync(stateFile(`hook-failed.${client}`)), true);
    assert.deepEqual(leaksIn([stdout, stderr, readTree(world.hooks.account.home)].join("\n"), fragments), []);
  });
}
