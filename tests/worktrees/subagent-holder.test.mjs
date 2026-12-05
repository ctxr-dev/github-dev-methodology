import assert from "node:assert/strict";
import { test } from "node:test";
import { holderOf, rootSessionOf } from "../../plugins/calmer/skills/calmer/scripts/core/leases/holder.mjs";
import { sessionFromEnvironment } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/runtime.mjs";
import { release, work } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs";
import { makeEnv } from "./lib/env.mjs";

const ROOT_ID = "01a1faa5-03d2-75c8-b67d-da95b1ee053e";
const SUB_ID = "01a244ca-b875-7555-b710-2485514141ab";
const SESSIONS = "/home/dev/.omp/agent/sessions/-work-projects-acme-widgets";
const ROOT_FOLDER = `${SESSIONS}/2026-11-20T20-28-00-850Z_${ROOT_ID}`;
const ROOT_FILE = `${ROOT_FOLDER}.jsonl`;
const SUB_FILE = `${ROOT_FOLDER}/FixLeases.jsonl`;
const NESTED_FILE = `${ROOT_FOLDER}/RevCore.CoreSeamsOutputPreview.jsonl`;

const subagentEnv = { PI_SESSION_ID: SUB_ID, PI_SESSION_FILE: SUB_FILE };
const rootEnv = { PI_SESSION_ID: ROOT_ID, PI_SESSION_FILE: ROOT_FILE };

test("the root session id comes from the folder that holds a subagent session file", () => {
  assert.equal(rootSessionOf(SUB_FILE), ROOT_ID);
  assert.equal(rootSessionOf(NESTED_FILE), ROOT_ID);
  assert.equal(rootSessionOf(ROOT_FILE), null);
  assert.equal(rootSessionOf(`${SESSIONS}/FixLeases.jsonl`), null);
  assert.equal(rootSessionOf(`${SESSIONS}/2026-11-20T20-28-00-850Z_not-a-session/FixLeases.jsonl`), null);
  assert.equal(rootSessionOf(`2026-11-20T20-28-00-850Z_${ROOT_ID}/FixLeases.jsonl`), null);
  assert.equal(rootSessionOf(""), null);
  assert.equal(rootSessionOf(undefined), null);
});

test("an OMP subagent resolves to the root session and does not lease for itself", () => {
  const session = sessionFromEnvironment({ env: subagentEnv });
  assert.deepEqual(session, { client: "omp", id: SUB_ID, agentKind: "sub", parentId: ROOT_ID });
  assert.deepEqual(holderOf(session), { holder: ROOT_ID, sessionId: SUB_ID, client: "omp", leasesForItself: false });
});

test("an OMP root session, and an OMP session without a session file, stay their own holder", () => {
  assert.deepEqual(sessionFromEnvironment({ env: rootEnv }), { client: "omp", id: ROOT_ID, agentKind: "main", parentId: null });
  assert.deepEqual(sessionFromEnvironment({ env: { PI_SESSION_ID: SUB_ID } }), { client: "omp", id: SUB_ID, agentKind: "main", parentId: null });
  assert.deepEqual(sessionFromEnvironment({ env: { CLAUDE_CODE_SESSION_ID: "c-1", PI_SESSION_FILE: SUB_FILE } }), { client: "claude", id: "c-1", agentKind: "main", parentId: null });
});

test("a key the root session holds can be continued by its subagent, and the other way round", async (t) => {
  const env = makeEnv(t);
  const rootSession = sessionFromEnvironment({ env: rootEnv });
  const subSession = sessionFromEnvironment({ env: subagentEnv });
  assert.equal((await work(env.kit(rootSession), { key: "ABC-7" })).exit, 0);
  const again = await work(env.kit(subSession), { key: "ABC-7" });
  assert.equal(again.exit, 0, again.lines.join("\n"));
  const kit = env.kit(rootSession);
  const head = kit.chains.read(kit.chains.dirOf(kit.repository.identity, "ABC-7")).head;
  assert.equal(head.session_id, ROOT_ID);
  assert.equal((await release(env.kit(subSession), { key: "ABC-7" })).exit, 0);
});

test("a key a subagent claims is recorded under the root session", async (t) => {
  const env = makeEnv(t);
  const claimed = await work(env.kit(sessionFromEnvironment({ env: subagentEnv })), { key: "ABC-8" });
  assert.equal(claimed.exit, 0, claimed.lines.join("\n"));
  const kit = env.kit(sessionFromEnvironment({ env: rootEnv }));
  const head = kit.chains.read(kit.chains.dirOf(kit.repository.identity, "ABC-8")).head;
  assert.equal(head.session_id, ROOT_ID);
  assert.equal((await release(kit, { key: "ABC-8" })).exit, 0);
});
