import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { runDoctor } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/run.mjs";
import { installMasker, resetMasker } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { githubHost } from "../../plugins/calmer/skills/calmer/scripts/providers/github/adapter.mjs";
import { composeWorld } from "../seams/lib/compose-world.mjs";
import { seededMasker } from "../seams/lib/masker.mjs";
import { SCRIPTS_DIR, tmpDir, writeFiles } from "../seams/lib/tmp.mjs";

const NODE_ID = "R_kgDOAbCdEf";
const ROOT_COMMIT = "0123456789abcdef0123456789abcdef01234567";
const REPO = { node_id: NODE_ID, default_branch: "trunk", allow_squash_merge: true, allow_merge_commit: false, allow_rebase_merge: false, allow_auto_merge: true, delete_branch_on_merge: true, private: false, owner: { type: "Organization" } };
const answer = (body) => ({ body });
const FINGERPRINT = "change-host.fingerprint";
const checkFile = `export { doctorChecks } from "${pathToFileURL(join(SCRIPTS_DIR, "core/doctor-checks/change-host.mjs")).href}";\n`;

function rulesOf(state) {
  const rules = () => [
    { type: "pull_request", ruleset_id: 7, parameters: { required_approving_review_count: 1 } },
    { type: "required_status_checks", ruleset_id: 7, parameters: { required_status_checks: state.checks.map((context) => ({ context })) } },
  ];
  return {
    rest: async (method, path) => {
      if (state.failing) throw new Error("HTTP 403: forbidden");
      if (path === "repos/acme/widgets") return answer(REPO);
      if (path.startsWith("repos/acme/widgets/rules/branches/")) return answer(rules());
      if (path === "repos/acme/widgets/rulesets/7") return answer({ current_user_can_bypass: "never" });
      if (path.startsWith("repos/acme/widgets/labels")) return answer([]);
      throw new Error(`unexpected ${method} ${path}`);
    },
    graphql: async () => answer({ data: { repository: { issueTypes: { nodes: [{ name: "Task" }] } } } }),
  };
}

function setUp(t) {
  installMasker(seededMasker());
  t.after(() => resetMasker());
  const state = { checks: ["build"], failing: false };
  const transport = rulesOf(state);
  const registry = Object.freeze([Object.freeze({ ...githubHost, create: (options) => githubHost.create({ ...options, transport }) })]);
  const world = composeWorld(t, { registry });
  const checksDir = writeFiles(tmpDir(t, "doctor-run-"), { "change-host.mjs": checkFile });
  const file = join(world.home, "repos", "github.com", "acme", "widgets", "fingerprint.json");
  const run = async (args = []) => {
    const ctx = await world.context();
    return runDoctor(args, Object.assign(ctx, { checksDir, account: world.account, isTerminal: false, ancestor: null }));
  };
  const bytes = () => readFileSync(file);
  return { state, world, file, run, bytes };
}

const said = (result) => [...result.lines, ...result.warnings.map((entry) => entry.message), ...result.errors.map((entry) => entry.message)].join("\n");

test("a real doctor run stores the baseline on its first read, then the same rules write nothing", async (t) => {
  const { world, file, run, bytes } = setUp(t);
  assert.equal(existsSync(file), false);
  const first = await run();
  assert.equal(first.exit, 0, said(first));
  assert.match(said(first), /Calmer stored the fingerprint of the rules it read \([0-9a-f]{12}\)\. It will ask you when they change\./);
  const record = JSON.parse(bytes());
  assert.deepEqual(Object.keys(record), ["v", "nodeId", "fingerprint", "watched", "readAt"]);
  assert.equal(record.v, 2);
  assert.equal(record.nodeId, NODE_ID);
  assert.match(record.fingerprint, /^[0-9a-f]{64}$/);
  assert.deepEqual(record.watched.requiredChecks, ["build"]);
  assert.equal(new Date(record.readAt).toISOString(), record.readAt);
  assert.equal(file.startsWith(world.home), true);
  const before = bytes();
  const second = await run();
  assert.equal(second.exit, 0, said(second));
  assert.match(said(second), /^governance fingerprint [0-9a-f]{12}, the same as the one Calmer stored$/m);
  assert.equal(bytes().equals(before), true);
});

test("a real doctor run warns with the diff and names the accept command when a required check is added, and the file keeps its bytes", async (t) => {
  const { state, run, bytes } = setUp(t);
  await run();
  const before = bytes();
  state.checks = ["build", "lint"];
  const changed = await run();
  assert.equal(changed.exit, 0, said(changed));
  assert.deepEqual(changed.warnings.map((entry) => entry.id), [FINGERPRINT]);
  assert.match(changed.warnings[0].message, /^The rules of this repository changed since Calmer last read them: .*lint.*\. Ask the user whether to read them again and adjust the repository settings\. The stored fingerprint stays until they say yes\. To accept, run: calmer doctor --accept-rules\.$/);
  assert.equal(bytes().equals(before), true);
  const again = await run();
  assert.deepEqual(again.warnings.map((entry) => entry.id), [FINGERPRINT]);
  assert.equal(bytes().equals(before), true);
});

test("a real doctor run fails when the rules cannot be read, keeps the file, and says the same again once they can", async (t) => {
  const { state, run, bytes } = setUp(t);
  await run();
  const before = bytes();
  state.failing = true;
  const failed = await run();
  assert.equal(failed.exit, 1);
  assert.deepEqual(failed.errors.map((entry) => entry.id), ["change-host.governance"]);
  assert.match(failed.errors[0].message, /could not be read: HTTP 403: forbidden; the stored fingerprint was not changed$/);
  assert.equal(bytes().equals(before), true);
  state.failing = false;
  const back = await run();
  assert.equal(back.exit, 0, said(back));
  assert.match(said(back), /the same as the one Calmer stored$/m);
  assert.equal(bytes().equals(before), true);
});

test("a real doctor run keeps the keys of other changes in the same file when it stores the baseline", async (t) => {
  const { file, run, bytes } = setUp(t);
  writeFiles(join(file, ".."), { "fingerprint.json": `${JSON.stringify({ v: 2, rootCommit: ROOT_COMMIT })}\n` });
  const first = await run();
  assert.equal(first.exit, 0, said(first));
  const record = JSON.parse(bytes());
  assert.equal(record.rootCommit, ROOT_COMMIT);
  assert.equal(record.nodeId, NODE_ID);
  assert.deepEqual(Object.keys(record), ["v", "rootCommit", "nodeId", "fingerprint", "watched", "readAt"]);
});
