import assert from "node:assert/strict";
import { after, test } from "node:test";
import { decide } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide.mjs";
import { protectedVerdict } from "../../plugins/calmer/skills/calmer/scripts/core/authority/protected.mjs";
import { withPermissions } from "./lib/decide-kit.mjs";
import { buildHome, wiredContext } from "./lib/home-kit.mjs";

const home = buildHome({ settings: false });
after(() => home.remove());

const CLIENTS = [
  { client: "claude", cap: {} },
  { client: "codex", cap: {} },
  { client: "omp", cap: { hasUI: true } },
  { client: "omp", cap: { hasUI: false } },
];
const FACTS_ON_FEATURE_BRANCH = () => ({ branch: "feat/x", defaultBranch: "main", leased: true, detached: false });
const judge = (text, state, client, extra = {}) => decide(text, wiredContext(home, { ...client, settingsState: state, protectedVerdict, gitFacts: FACTS_ON_FEATURE_BRANCH, ...extra }));
const vanishedFinding = (result) => result.findings.find((entry) => entry.rule === "vanished-settings");

test("an ordinary call passes in the vanished state on every client", async () => {
  for (const client of CLIENTS) {
    for (const text of ["ls", "git status", "echo hi", "cat ~/.calmer/state/switch.json"]) {
      assert.deepEqual(await judge(text, "vanished", client), { decision: "allow", reason: "", rule: null, findings: [] }, `${client.client} ${text}`);
    }
  }
});

test("a protected write is not passed in the vanished state and the vanished rule is among its findings", async () => {
  for (const client of CLIENTS) {
    for (const text of ["echo x > ~/.zshrc", "sh -c 'echo x > ~/.zshrc'"]) {
      const result = await judge(text, "vanished", client);
      assert.notEqual(result.decision, "allow", `${client.client} ${text}`);
      assert.equal(vanishedFinding(result)?.decision, client.client === "claude" || (client.client === "omp" && client.cap.hasUI) ? "ask" : "deny", `${client.client} ${text}`);
    }
  }
});

test("the same protected write meets no vanished rule when the settings exist or were never written", async () => {
  for (const state of ["configured", "never-configured"]) {
    const result = await judge("echo x > ~/.zshrc", state, CLIENTS[0]);
    assert.equal(result.decision, "ask", String(state));
    assert.equal(vanishedFinding(result), undefined, String(state));
  }
});

test("the vanished rule judges the unit that holds the protected path and not the whole call", async () => {
  const result = await judge("sh -c 'echo x > ~/.zshrc'", "vanished", CLIENTS[0]);
  const units = result.findings.filter((entry) => entry.rule === "vanished-settings").map((entry) => entry.unit);
  assert.equal(units.length > 0 && units.every((unit) => unit > 0), true, JSON.stringify(units));
});

test("a merge-class call is denied on every client whatever the repository setting says", async () => {
  for (const client of CLIENTS) {
    for (const config of [{ setUp: false, permissions: {} }, { setUp: true, permissions: withPermissions("scoped") }, { setUp: true, permissions: withPermissions("ask") }]) {
      for (const text of ["gh pr merge 5", "gh pr merge 5 --auto", "gh pr edit 5 --title x"]) {
        const result = await judge(text, "vanished", client, { config });
        assert.equal(result.decision, "deny", `${client.client} ${text}`);
        assert.equal(vanishedFinding(result)?.decision, "deny", `${client.client} ${text}`);
      }
    }
  }
});

test("a push to the default branch is merge-class and a push to another branch only asks", async () => {
  for (const client of CLIENTS) {
    const toDefault = await judge("git push origin main", "vanished", client);
    assert.equal(toDefault.decision, "deny", client.client);
    assert.equal(vanishedFinding(toDefault)?.decision, "deny", client.client);
    const toFeature = await judge("git push origin feat/x", "vanished", client);
    assert.equal(vanishedFinding(toFeature)?.decision, client.client === "claude" || (client.client === "omp" && client.cap.hasUI) ? "ask" : "deny", client.client);
  }
  const unknown = await judge("git push origin main", "vanished", CLIENTS[0], { gitFacts: () => null });
  assert.equal(vanishedFinding(unknown)?.decision, "ask");
  assert.equal(unknown.decision, "ask");
});

test("a locked call that is not merge-class asks in the vanished state", async () => {
  for (const text of ["git commit -m x", "git push origin feat/x"]) {
    const result = await judge(text, "vanished", CLIENTS[0]);
    assert.equal(vanishedFinding(result)?.decision, "ask", text);
  }
});

test("a calmer init or config set asks to restore the settings in the vanished state and only there", async () => {
  const restore = (result) => result.findings.find((entry) => entry.rule === "vanished-restore");
  for (const text of ["calmer init", "calmer config set permissions.merge never"]) {
    assert.equal(restore(await judge(text, "vanished", CLIENTS[0]))?.decision, "ask", text);
    assert.equal(restore(await judge(text, "configured", CLIENTS[0])), undefined, text);
  }
  assert.equal((await judge("calmer config guard on", "vanished", CLIENTS[0])).decision, "allow");
});

test("a vanished-settings question that a client cannot ask is a deny that stands for an ask, and a merge-class deny is not", async () => {
  for (const client of CLIENTS.filter((entry) => entry.client === "codex" || (entry.client === "omp" && !entry.cap.hasUI))) {
    const question = await judge("git push origin feat/x", "vanished", client);
    assert.equal(question.decision, "deny", client.client);
    assert.equal(question.asked, true, client.client);
    const lock = await judge("git push origin main", "vanished", client);
    assert.equal(lock.decision, "deny", client.client);
    assert.equal(lock.asked, undefined, client.client);
  }
});
