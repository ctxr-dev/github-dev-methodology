import assert from "node:assert/strict";
import { join } from "node:path";
import { after, test } from "node:test";
import { REASON_MAX } from "../../plugins/calmer/skills/calmer/scripts/core/launcher-contract.mjs";
import { TERMINAL_LINE } from "../../plugins/calmer/skills/calmer/scripts/core/authority/reason-text.mjs";
import { decide } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide.mjs";
import { quotedSentences, reasonOfCopy } from "./lib/copy-kit.mjs";
import { bareContext, buildHome, factsOf } from "./lib/home-kit.mjs";
import { CLIENTS, FILE_REASON, FILE_TOOLS, REPO_STATES, askDecisionOf, buildLayers, contextFor, failuresOf, fileProbes, shellProbes } from "./lib/sentinel-probes.mjs";

const home = buildHome();
after(() => home.remove());

const loadReal = async (name) => import(`../../plugins/calmer/skills/calmer/scripts/core/authority/${name}`);
const NATIVE = { claude: ["Edit", "Write", "MultiEdit", "NotebookEdit"], codex: ["apply_patch"], omp: ["edit", "write"] };
const TARGETS = ["~/.calmer.configured", "~/.calmer/state/switch.json"];

test("copy item 69 is the reason that this suite holds the rows to, and it names the write of the sentinel by any tool", () => {
  assert.match(quotedSentences("69"), /it does not let an agent write the sentinel file with any tool/);
  assert.match(reasonOfCopy("69", "sentinel-file-tool"), new RegExp(`^sentinel-file-tool: Calmer does not let an agent run a command on Calmer's home folder.*${TERMINAL_LINE}\\.$`));
  assert.ok(reasonOfCopy("69", "sentinel-file-tool").length <= REASON_MAX);
});

test("every file tool of every client is denied on the sentinel and the switch file under every authority value and every state of the repo", async () => {
  const layers = await buildLayers(loadReal);
  assert.deepEqual(await failuresOf({ home, layers, probes: fileProbes(home) }), []);
});

test("the native tool of each client is denied with the approved frame sentence of the file-tool row and the same words on every client", async () => {
  const facts = factsOf(home);
  const expected = FILE_REASON;
  for (const [family, tools] of Object.entries(NATIVE)) {
    for (const client of CLIENTS.filter((entry) => entry.client === family)) {
      for (const tool of tools) {
        for (const path of TARGETS) {
          const result = await decide({ tool, path }, contextFor(home, facts, client, REPO_STATES[0]));
          assert.deepEqual([result.decision, result.rule, result.reason], ["deny", "sentinel-file-tool", expected], `${client.name} ${tool} ${path}`);
          assert.ok(result.reason.endsWith(`${TERMINAL_LINE}.`) && result.reason.length <= REASON_MAX);
        }
      }
    }
  }
});

test("a file tool that decide reaches with no facts and no verdict of the caller is denied the same way", async () => {
  for (const tool of FILE_TOOLS) {
    for (const path of [...TARGETS, join(home.account, ".calmer.configured")]) {
      const result = await decide({ tool, path }, bareContext(home));
      assert.deepEqual([result.decision, result.rule], ["deny", "sentinel-file-tool"], `${tool} ${path}`);
    }
  }
});

test("every finding of a denied file tool that names the sentinel is the deny of the file-tool rule and no other rule speaks", async () => {
  const facts = factsOf(home);
  for (const client of CLIENTS) {
    const result = await decide({ tool: "Write", path: "~/.calmer.configured" }, contextFor(home, facts, client, REPO_STATES[3]));
    assert.ok(result.findings.length >= 1, client.name);
    assert.deepEqual([...new Set(result.findings.map((entry) => `${entry.rule}:${entry.decision}`))], ["sentinel-file-tool:deny"], client.name);
  }
});

test("a file tool on anything else is not denied by the sentinel rules, and a read tool is not judged at all", async () => {
  const facts = factsOf(home);
  for (const client of CLIENTS) {
    const context = (state) => contextFor(home, facts, client, state);
    const passed = [join(home.cwd, "notes.txt"), "~/.calmer.configured.bak", "~/work/.calmer.configured"];
    for (const path of passed) assert.equal((await decide({ tool: "Write", path }, context(REPO_STATES[3]))).decision, "allow", `${client.name} ${path}`);
    for (const tool of ["Read", "Grep", "Glob", "read"]) {
      for (const path of TARGETS) assert.equal((await decide({ tool, path }, context(REPO_STATES[0]))).decision, "allow", `${client.name} ${tool} ${path}`);
    }
    for (const path of ["~/.calmer/config.json", "~/.calmer/state/node-path", "~/.calmer/state/switch.json.bak"]) {
      const result = await decide({ tool: "Edit", path }, context(REPO_STATES[0]));
      assert.deepEqual([result.decision, result.rule], [askDecisionOf(client), "policy-files"], `${client.name} ${path}`);
    }
  }
});

test("the shell forms stay denied on every client, the state folder as a whole is denied and a file below it keeps its ask while the readers and calmer config guard on pass", async () => {
  const layers = await buildLayers(loadReal);
  assert.deepEqual(await failuresOf({ home, layers, probes: shellProbes() }), []);
});

test("the shell write of the sentinel is denied with the reason of copy item 69 under the shell rule id", async () => {
  const facts = factsOf(home);
  for (const client of CLIENTS) {
    const result = await decide("echo x > ~/.calmer.configured", contextFor(home, facts, client, REPO_STATES[1]));
    assert.deepEqual([result.decision, result.rule, result.reason], ["deny", "sentinel-home-write", reasonOfCopy("69", "sentinel-home-write")], client.name);
  }
});

test("a write of the sentinel in the middle of a grouped call is denied and its reader neighbours pass", async () => {
  const facts = factsOf(home);
  const context = contextFor(home, facts, CLIENTS[0], REPO_STATES[1]);
  for (const text of ["ls && echo x > ~/.calmer.configured", "cat ~/.calmer/state/switch.json; echo x > ~/.calmer/state/switch.json", "bash -c 'echo x > ~/.calmer.configured'", "echo ~/.calmer.configured | xargs rm"]) {
    assert.equal((await decide(text, context)).decision, "deny", text);
  }
  assert.equal((await decide("cat ~/.calmer/state/switch.json | jq .", context)).decision, "allow");
});
