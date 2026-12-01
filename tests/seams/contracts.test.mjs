import assert from "node:assert/strict";
import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { CONTRACT_VALIDATORS, validateContracts } from "../../plugins/calmer/skills/calmer/scripts/commands/validate-release/core-seams.mjs";
import { REPO_ROOT, tmpDir } from "./lib/tmp.mjs";

const FIXTURES = "tests/fixtures/contracts";

function copyOfFixtures(t) {
  const root = tmpDir(t, "contracts-");
  cpSync(join(REPO_ROOT, FIXTURES), join(root, FIXTURES), { recursive: true });
  return root;
}

function edit(root, name, change) {
  const file = join(root, FIXTURES, name);
  writeFileSync(file, `${JSON.stringify(change(JSON.parse(readFileSync(file, "utf8"))), null, 2)}\n`);
}

test("every frozen payload of this change has a schema validator and a golden that validates", () => {
  assert.deepEqual(validateContracts(REPO_ROOT), []);
  const index = JSON.parse(readFileSync(join(REPO_ROOT, FIXTURES, "index.json"), "utf8"));
  const names = index.payloads.map((payload) => payload.name);
  for (const required of ["enums", "reasons", "person", "snapshot", "envelope-ok", "envelope-failure", "events-seed", "upstream", "masking-contract", "text-classes-contract", "exec-stream", "preview-config", "preview-pr-round", "preview-contribute-send", "preview-cleanup"]) {
    assert.ok(names.includes(required), required);
  }
  for (const payload of index.payloads) assert.ok(payload.validator in CONTRACT_VALIDATORS, payload.name);
});

test("a golden that breaks its schema is named: missing headPushedAt, edited digest, Person with no kind", (t) => {
  const root = copyOfFixtures(t);
  edit(root, "snapshot.json", ({ headPushedAt, ...rest }) => rest);
  edit(root, "preview-config.json", (preview) => ({ ...preview, touches: [{ ...preview.touches[0], to: "autonomous" }] }));
  edit(root, "person.json", ({ kind, ...rest }) => rest);
  const problems = validateContracts(root).join("\n");
  assert.match(problems, /snapshot: headPushedAt is missing/);
  assert.match(problems, /preview-config: the digest does not match the content/);
  assert.match(problems, /person: person\.kind must be one of/);
});

test("an enum list, the reason count, an event line and the upstream list that drift are all caught", (t) => {
  const root = copyOfFixtures(t);
  edit(root, "enums.json", (enums) => ({ ...enums, mergeState: [...enums.mergeState, "extra"] }));
  edit(root, "reasons.json", (reasons) => ({ ...reasons, count: 22 }));
  edit(root, "upstream.json", (upstream) => ({ ...upstream, methods: upstream.methods.slice(1) }));
  writeFileSync(join(root, FIXTURES, "events-seed.jsonl"), `${JSON.stringify({ proto: 2, event: "state", pr: "x", verdict: "wait", reason: "made_up", needs_you: "no", exit: "3", at: "t" })}\n`);
  const problems = validateContracts(root).join("\n");
  assert.match(problems, /enums\.mergeState differs/);
  assert.match(problems, /count must be 23/);
  assert.match(problems, /upstream methods differs/);
  assert.match(problems, /events-seed: proto must be 1/);
  assert.match(problems, /events-seed: reason made_up is not in the frozen enum/);
});

test("a golden missing from the index, an unknown validator and a missing file are reported", (t) => {
  const root = copyOfFixtures(t);
  writeFileSync(join(root, FIXTURES, "orphan.json"), "{}\n");
  edit(root, "index.json", (index) => ({ payloads: [...index.payloads, { name: "ghost", validator: "nothing", golden: "ghost.json" }, { name: "gone", validator: "person", golden: "gone.json" }] }));
  const problems = validateContracts(root);
  assert.ok(problems.includes("orphan.json is in tests/fixtures/contracts but not listed in index.json"));
  assert.ok(problems.includes("ghost: no validator named nothing"));
  assert.ok(problems.includes("gone: the golden gone.json is missing"));
});

test("the masking contract fixture names exactly mask, scan and assertSendable and a real loadFolder result matches its shape", async (t) => {
  const { loadFolder } = await import("../../plugins/calmer/skills/calmer/scripts/core/data.mjs");
  const contract = JSON.parse(readFileSync(join(REPO_ROOT, FIXTURES, "masking-contract.json"), "utf8"));
  assert.deepEqual(contract.exports, ["mask", "scan", "assertSendable"]);
  assert.deepEqual(Object.keys(loadFolder(tmpDir(t))).sort(), contract.folderResult);
  assert.deepEqual(CONTRACT_VALIDATORS["masking-contract"]({ ...contract, example: "ghp_1234" }), ["the mask example does not follow <prefix>****...(<n>)"]);
});
