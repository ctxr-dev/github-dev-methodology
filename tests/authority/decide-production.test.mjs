import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { accountFolder } from "../../plugins/calmer/skills/calmer/scripts/core/paths.mjs";
import { decide } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide.mjs";
import { NO_HITS, bareContext, buildHome, factsOf } from "./lib/home-kit.mjs";

const standard = buildHome();
const custom = buildHome({ homeName: join("elsewhere", "calmer-home") });
const broken = buildHome({ sentinel: false });
mkdirSync(join(broken.account, ".calmer.configured"));
after(() => [standard, custom, broken].forEach((home) => home.remove()));

const CLIENTS = [{ client: "claude" }, { client: "codex" }, { client: "omp", cap: { hasUI: true } }];
const rulesOf = (result) => result.findings.map((entry) => `${entry.rule}:${entry.decision}`);

test("with no protected verdict in the context decide judges with the real one, on the facts of the account", async () => {
  for (const client of CLIENTS) {
    const asked = await decide("echo x > ~/.zshrc", bareContext(standard, client));
    assert.equal(asked.rule, "policy-files", client.client);
    assert.equal(asked.decision, client.client === "codex" ? "deny" : "ask", client.client);
    const denied = await decide("echo x > ~/.calmer.configured", bareContext(standard, client));
    assert.deepEqual([denied.decision, denied.rule], ["deny", "sentinel-home-write"], client.client);
    assert.deepEqual(await decide("cat ~/.calmer/state/switch.json", bareContext(standard, client)), { decision: "allow", reason: "", rule: null, findings: [] }, client.client);
  }
});

test("the real verdict reads the home that the sentinel names and not the default home", async () => {
  const inside = join(custom.calmerHome, "state", "switch.json");
  assert.deepEqual(rulesOf(await decide(`echo x > ${inside}`, bareContext(custom))), ["sentinel-home-write:deny", "policy-files:ask"]);
  assert.equal((await decide(`echo x > ${join(custom.account, ".calmer", "state", "switch.json")}`, bareContext(custom))).rule, null);
});

test("with no account or home in the context the file-tool row judges the sentinel of the account and the home of the sentinel", async () => {
  const rowOnly = (home, extra = {}) => bareContext(home, { protectedVerdict: NO_HITS, ...extra });
  for (const client of CLIENTS) {
    const switchFile = await decide({ tool: "Write", path: join(custom.calmerHome, "state", "switch.json") }, rowOnly(custom, client));
    assert.deepEqual([switchFile.decision, switchFile.rule], ["deny", "sentinel-file-tool"], client.client);
    const sentinel = await decide({ tool: "Edit", path: join(custom.account, ".calmer.configured") }, rowOnly(custom, client));
    assert.deepEqual([sentinel.decision, sentinel.rule], ["deny", "sentinel-file-tool"], client.client);
  }
  const unrelated = await decide({ tool: "Write", path: join(custom.cwd, "note.txt") }, rowOnly(custom));
  assert.equal(unrelated.decision, "allow");
  const { account: ignored, ...noAccount } = rowOnly(standard);
  const real = await decide({ tool: "Write", path: join(accountFolder(), ".calmer.configured") }, noAccount);
  assert.deepEqual([real.decision, real.rule], ["deny", "sentinel-file-tool"]);
});

test("a protected verdict, facts, an account or a home that the caller gives are used and not replaced", async () => {
  const hit = { rule: "policy-files", decision: "ask", reason: "policy-files: stub", unit: 0, action: "change a policy file" };
  const stubbed = await decide("ls", bareContext(standard, { protectedVerdict: () => ({ hits: [hit], exempt: false, exemptUnits: [] }) }));
  assert.deepEqual([stubbed.decision, stubbed.rule], ["ask", "policy-files"]);
  assert.equal((await decide("echo x > ~/.zshrc", bareContext(standard, { protectedVerdict: NO_HITS }))).decision, "allow");
  const recorded = join(standard.root, "bin", "recorded-node");
  const given = bareContext(standard, { protectedFacts: factsOf(standard, { recordedTools: [recorded] }) });
  assert.equal((await decide(`echo x > ${recorded}`, given)).rule, "policy-files");
  assert.equal((await decide(`echo x > ${recorded}`, bareContext(standard))).rule, null);
  const elsewhere = join(standard.root, "other-home");
  const home = await decide({ tool: "Write", path: join(elsewhere, "state", "switch.json") }, bareContext(standard, { protectedVerdict: NO_HITS, calmerHome: elsewhere }));
  assert.equal(home.rule, "sentinel-file-tool");
  const own = await decide({ tool: "Write", path: join(standard.calmerHome, "state", "switch.json") }, bareContext(standard, { protectedVerdict: NO_HITS, calmerHome: elsewhere }));
  assert.equal(own.decision, "allow");
});

test("facts that cannot be read are a decide-error deny and never a thrown error or a pass", async () => {
  for (const call of ["ls", { tool: "Write", path: join(broken.cwd, "a.txt") }, { tool: "mcp", name: "x", fields: {} }]) {
    for (const client of CLIENTS) {
      const result = await decide(call, bareContext(broken, client));
      assert.deepEqual([result.decision, result.rule], ["deny", "decide-error"], `${client.client} ${JSON.stringify(call)}`);
    }
  }
});

test("a context that decide refuses is refused before any facts are read", async () => {
  await assert.rejects(decide("ls", bareContext(broken, { client: "cursor" })), /unknown client/);
  await assert.rejects(decide("ls", bareContext(broken, { patterns: undefined })), /patterns/);
});
