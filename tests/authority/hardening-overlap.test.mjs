import assert from "node:assert/strict";
import { test } from "node:test";
import { ROW_MODULES, decide } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide.mjs";
import { createDecider } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide-engine.mjs";
import { productionContext } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide-defaults.mjs";
import { protectedVerdict } from "../../plugins/calmer/skills/calmer/scripts/core/authority/protected.mjs";
import { DENY_RULES } from "../../plugins/calmer/skills/calmer/scripts/core/authority/protected-reasons.mjs";
import { loadOracle } from "./expand.mjs";
import { CLIENTS, SOLO } from "./lib/hardening-kit.mjs";
import { matrixContext } from "./lib/matrix-kit.mjs";

const PIN = "git update-ref -d refs/calmer/pruned/feat/x/20260101T000000Z-1111111";
const EXTRA = Object.freeze({
  "leased-ref-pins": { calls: [PIN] },
  "vanished-settings": { calls: ["gh pr merge 5"], extra: { settingsState: "vanished" } },
  "sentinel-file-tool": { calls: [{ tool: "Edit", path: "/h/.calmer.configured" }, { tool: "Write", path: "~/.calmer.configured" }] },
  "sentinel-home-write": { calls: ["rm -rf ~/.calmer", "echo x > ~/.calmer.configured"] },
});
const NAMED = Object.freeze({
  "skip-checks": ["HUSKY=0 git commit -m x", "SKIP=lint git commit -m x", "git config core.hooksPath /tmp", "git config include.path /tmp/c", "git config includeIf.gitdir:/a/.path /tmp/c", "git config extensions.worktreeConfig true"],
  "git-option": ["git -c color.ui=never diff"],
  "git-env-word": ["GIT_CONFIG_COUNT=0 git status", "HOME=/tmp/h git status", "env -u HOME git status"],
  "force-push": ["git push origin +main"],
});

const oracle = loadOracle();
const callOf = (entry) => (typeof entry === "string" ? entry : entry.call);
const fixedDeny = oracle.fixed.filter((row) => row.decision === "deny");
const IDS = [...new Set([...fixedDeny.map((row) => row.row), ...Object.keys(EXTRA)])];
const rowIds = new Set(ROW_MODULES.flatMap((module) => module.rows.map((row) => row.id)));

function oracleCalls(id) {
  const row = fixedDeny.find((entry) => entry.row === id);
  return row === undefined ? [] : row.calls.filter((entry) => typeof entry === "string" || entry.finds === undefined).map(callOf);
}

function decider(id) {
  const modules = ROW_MODULES.map((module) => ({ ...module, rows: module.rows.filter((row) => row.id !== id) }));
  return createDecider(modules, productionContext);
}

function withoutHit(id) {
  return (call, context) => {
    const verdict = protectedVerdict(call, context);
    return { ...verdict, hits: verdict.hits.filter((hit) => hit.rule !== id) };
  };
}

const contextOf = (extra = {}) => matrixContext({ ...SOLO, client: CLIENTS[0], ...extra });

async function overlaps(id, call, extra) {
  const full = await decide(call, contextOf(extra));
  const reduced = await decider(id)(call, contextOf({ ...extra, ...(DENY_RULES.includes(id) ? { protectedVerdict: withoutHit(id) } : {}) }));
  return { full, reduced };
}

for (const id of IDS) {
  test(`C227: ${id} has a call that only that row denies, and without the row that call is not denied`, async () => {
    const calls = [...(EXTRA[id]?.calls ?? []), ...oracleCalls(id), ...(NAMED[id] ?? [])];
    assert.ok(calls.length > 0, `${id} has no positive`);
    const own = [];
    for (const call of calls) {
      const { full, reduced } = await overlaps(id, call, EXTRA[id]?.extra);
      assert.equal(full.decision, "deny", `${id}: ${JSON.stringify(call)} is not denied by the full decider`);
      if (reduced.decision !== "deny") own.push(call);
    }
    assert.ok(own.length > 0, `${id} hides behind another row: no call of it changes when it is removed`);
    for (const call of NAMED[id] ?? []) assert.ok(own.includes(call), `${id}: the named call ${call} is denied by another row too`);
  });
}

test("C227: the full decider names the row that a positive belongs to", async () => {
  for (const id of IDS) {
    for (const call of [...(EXTRA[id]?.calls ?? []), ...oracleCalls(id)]) {
      const result = await decide(call, contextOf(EXTRA[id]?.extra));
      assert.ok(result.findings.some((finding) => finding.rule === id), `${id}: ${JSON.stringify(call)} -> ${result.findings.map((finding) => finding.rule)}`);
    }
  }
});

test("C227: a row id that is neither a row nor a protected rule is a typo in the table", () => {
  for (const id of IDS) assert.ok(rowIds.has(id) || DENY_RULES.includes(id), id);
});

test("C227: the sentinel file-tool row and the verdict rule of the same name deny the same call, and only taking out both lets it through", async () => {
  const call = EXTRA["sentinel-file-tool"].calls[0];
  assert.equal((await decider("sentinel-file-tool")(call, contextOf())).decision, "deny");
  assert.equal((await createDecider(ROW_MODULES, productionContext)(call, contextOf({ protectedVerdict: withoutHit("sentinel-file-tool") }))).decision, "deny");
  assert.notEqual((await decider("sentinel-file-tool")(call, contextOf({ protectedVerdict: withoutHit("sentinel-file-tool") }))).decision, "deny");
});
