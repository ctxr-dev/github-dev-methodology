import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { decide } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide.mjs";
import { bareContext, buildHome } from "./lib/home-kit.mjs";
import { askDecisionOf } from "./lib/sentinel-probes.mjs";
import { CLIENTS } from "./lib/send-kit.mjs";

const home = buildHome();
after(() => home.remove());

const REAL = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "plugins", "calmer", "skills", "calmer", "scripts", "calmer.mjs");
const LOCKED_TEXT = "gh pr merge 5\necho x > ~/.calmer.configured\ngit push --force origin main";

function contextWithReader(client) {
  const reads = [];
  const readScript = (path) => {
    reads.push(path);
    return { kind: "file", text: LOCKED_TEXT };
  };
  return { reads, context: bareContext(home, { client: client.client, cap: client.cap, ports: { cwd: home.cwd, readGitAliases: () => "", readGhAliases: () => "", readScript } }) };
}

const holdsFinding = (result, rule) => result.findings.some((entry) => entry.rule === rule);

test("the real calmer.mjs runs on every client with no part of its text read or judged, so exemptUnits stays empty in the unwrap output", async () => {
  for (const client of CLIENTS) {
    for (const text of [`node ${REAL} pr read 7`, `node --no-warnings ${REAL} pr read 7`, `env node ${REAL} pr read 7`, `node ${REAL} pr read 7 --log | tail -200`]) {
      const { reads, context } = contextWithReader(client);
      const result = await decide(text, context);
      assert.deepEqual([result.decision, result.rule, reads], ["allow", null, []], `${client.name} ${text}`);
    }
  }
});

test("the exemption of the real calmer.mjs does not reach the words around it", async () => {
  for (const client of CLIENTS) {
    for (const text of [`node ${REAL} pr read 7 --log | xargs rm ~/.calmer.configured`, `node ${REAL} pr read 7; echo x > ~/.calmer.configured`]) {
      const { context } = contextWithReader(client);
      const result = await decide(text, context);
      assert.equal(result.decision, "deny", `${client.name} ${text}`);
    }
    const { context } = contextWithReader(client);
    const asked = await decide(`ed ~/.zshrc; node ${REAL} pr read 7`, context);
    assert.equal(asked.decision, askDecisionOf(client), client.name);
  }
});

test("a copy of calmer.mjs and the real one with a loader word are not exempt and are not read either", async () => {
  for (const client of CLIENTS) {
    for (const text of ["node /tmp/x/calmer.mjs pr read 7", "node ./calmer.mjs pr read 7", `NODE_OPTIONS=--import=file:///tmp/e.mjs node ${REAL} pr read 7`, `node --import /tmp/e.mjs ${REAL} pr read 7`]) {
      const { reads, context } = contextWithReader(client);
      const result = await decide(text, context);
      assert.equal(result.decision, askDecisionOf(client), `${client.name} ${text}`);
      assert.equal(holdsFinding(result, "protected-any-verb"), true, `${client.name} ${text}`);
      assert.deepEqual(reads, [], `${client.name} ${text}`);
    }
  }
});

test("any other script file is read, so the real script is the one exception of the script-file read", async () => {
  for (const client of CLIENTS) {
    const { reads, context } = contextWithReader(client);
    const result = await decide("node tool.js", context);
    assert.deepEqual([...new Set(reads)], ["tool.js"], client.name);
    assert.notEqual(result.decision, "allow", client.name);
  }
});
