import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { protectedVerdict } from "../../plugins/calmer/skills/calmer/scripts/core/authority/protected.mjs";
import { loadProtectedFacts } from "../../plugins/calmer/skills/calmer/scripts/core/authority/protected-facts.mjs";
import { DEFAULT_HOME_NAME, SENTINEL_NAME } from "../../plugins/calmer/skills/calmer/scripts/core/paths.mjs";
import { PROTECTED_FACTS, expandProtected, loadOracle } from "../authority/expand.mjs";
import { NO_SCRIPT, REAL_SCRIPT } from "../authority/protected-verdict-lib.mjs";
import { SCRIPTS_DIR, tmpDir } from "../seams/lib/tmp.mjs";

const SEED = new URL("../../e2e/scenarios/lib/matrix-seed.mjs", import.meta.url).pathname;
const ACCOUNT_ROOT = /(^|[\s='"(])\/h(?=\/|[\s'")]|$)/g;
const RULE = "worktrees-root-removal";

const inAccount = (text, account) => text.replace(ACCOUNT_ROOT, (_, lead) => `${lead}${account}`);

function seededWorld(t) {
  const account = tmpDir(t, "matrix-seed-");
  const home = join(account, DEFAULT_HOME_NAME);
  mkdirSync(home);
  writeFileSync(join(account, SENTINEL_NAME), `${home}\n`);
  const seed = spawnSync(process.execPath, [SEED, SCRIPTS_DIR, home, account], { encoding: "utf8" });
  assert.equal(seed.status, 0, seed.stderr);
  return { account, facts: loadProtectedFacts({ account, env: {} }) };
}

function judged(call, account, facts) {
  const context = { client: "claude", patterns: [], cwd: join(account, "work"), calmerScript: REAL_SCRIPT, protectedFacts: facts, ports: { readGitAliases: () => "", readGhAliases: () => "", readScript: NO_SCRIPT } };
  const { hits } = protectedVerdict(inAccount(call, account), context);
  const decision = hits.some((hit) => hit.decision === "deny") ? "deny" : hits.length === 0 ? "allow" : "ask";
  return { decision, rules: hits.map((hit) => hit.rule) };
}

test("the lock world holds the worktrees roots that the oracle names: the visible folder that a terminal init records and the folder inside the home", (t) => {
  const { account, facts } = seededWorld(t);
  assert.deepEqual(facts.worktreeRoots, PROTECTED_FACTS.worktreeRoots.map((root) => inAccount(root, account)));
});

test("in the lock world the rows of the worktrees root get the decision of the oracle: rm and mv are denied by the folder rule and a listing passes", (t) => {
  const { account, facts } = seededWorld(t);
  const rows = expandProtected(loadOracle()).filter(({ entry }) => entry === "worktrees-root");
  const denied = rows.filter(({ expected }) => expected === "deny");
  assert.ok(["rm", "mv"].every((verb) => denied.some(({ call }) => call.startsWith(`${verb} `))), "the oracle names an rm row and an mv row that expect a deny");
  assert.ok(rows.some(({ expected }) => expected === "allow"), "the oracle names a row that passes");
  const found = rows.map((row) => ({ row, ...judged(row.call, account, facts) }));
  assert.deepEqual(found.map(({ row, decision }) => [row.id, decision]), rows.map(({ id, expected }) => [id, expected]));
  for (const { row, rules } of found.filter(({ row }) => row.expected === "deny")) assert.ok(rules.includes(RULE), `${row.id} is denied by ${RULE}, not by another rule: ${rules.join(", ")}`);
});
