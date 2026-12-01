import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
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
  for (const payload of index.payloads) {
    assert.ok(payload.schema !== undefined || payload.validator in CONTRACT_VALIDATORS, payload.name);
    if (payload.schema !== undefined) assert.ok(existsSync(join(REPO_ROOT, FIXTURES, "schemas", payload.schema)), payload.name);
  }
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
  writeFileSync(join(root, FIXTURES, "events-seed.jsonl"), `${JSON.stringify({ proto: 2, ts: "yesterday", repo: "", pr: "x", sha: "z", event: "state", needs_you: "no", reason: "made_up" })}\n`);
  const problems = validateContracts(root).join("\n");
  assert.match(problems, /enums\.mergeState differs/);
  assert.match(problems, /count must be 23/);
  assert.match(problems, /upstream methods differs/);
  assert.match(problems, /events-seed: proto must be 1/);
  assert.match(problems, /events-seed: event must be one of ci, review, ready, queue, merged, closed, handoff/);
  assert.match(problems, /events-seed: reason must be one of all_green/);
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

function addSchemaPayload(root, { name = "demo", schema, value, golden = JSON.stringify(value) }) {
  const folder = join(root, FIXTURES);
  mkdirSync(join(folder, "schemas"), { recursive: true });
  writeFileSync(join(folder, "schemas", `${name}.schema.json`), JSON.stringify(schema));
  writeFileSync(join(folder, `${name}.json`), golden);
  edit(root, "index.json", (index) => ({ payloads: [...index.payloads, { name, schema: `${name}.schema.json`, golden: `${name}.json` }] }));
}

const DEMO_SCHEMA = { type: "object", required: ["a"], properties: { a: { type: "integer" } } };

test("an entry that names a schema file has its golden checked against that schema", (t) => {
  const bad = copyOfFixtures(t);
  addSchemaPayload(bad, { schema: DEMO_SCHEMA, value: { a: "x" } });
  assert.ok(validateContracts(bad).includes("demo: a must be an integer"));
  const good = copyOfFixtures(t);
  addSchemaPayload(good, { schema: DEMO_SCHEMA, value: { a: 1 } });
  assert.deepEqual(validateContracts(good), []);
});

test("a golden that is not json is named and does not stop the other checks", (t) => {
  const root = copyOfFixtures(t);
  addSchemaPayload(root, { schema: DEMO_SCHEMA, golden: "{ nope" });
  assert.ok(validateContracts(root).includes("demo: the golden demo.json is not valid JSON"));
});

test("a schema that is missing, one that cannot be read, an unlisted schema file and an entry with no checker are all reported", (t) => {
  const root = copyOfFixtures(t);
  const folder = join(root, FIXTURES);
  mkdirSync(join(folder, "schemas"), { recursive: true });
  writeFileSync(join(folder, "schemas", "broken.schema.json"), '{"requird": ["a"]}');
  writeFileSync(join(folder, "schemas", "orphan.schema.json"), "{}");
  edit(root, "index.json", (index) => ({
    payloads: [...index.payloads, { name: "gone", schema: "gone.schema.json", golden: "person.json" }, { name: "broken", schema: "broken.schema.json", golden: "person.json" }, { name: "plain", golden: "person.json" }],
  }));
  const problems = validateContracts(root);
  assert.ok(problems.includes("gone: the schema gone.schema.json is missing"));
  assert.ok(problems.includes('broken: the schema broken.schema.json is not valid: calmer: schema keyword "requird" is not supported'));
  assert.ok(problems.includes("orphan.schema.json is in tests/fixtures/contracts/schemas but not listed in index.json"));
  assert.ok(problems.includes("plain: needs a schema or a validator"));
});

test("the text-classes contract names the table and the generator that exist in the tree", () => {
  const contract = JSON.parse(readFileSync(join(REPO_ROOT, FIXTURES, "text-classes-contract.json"), "utf8"));
  assert.equal(contract.table, "plugins/calmer/skills/calmer/assets/data/unicode/unicode-classes.json");
  for (const path of [contract.table, contract.generator]) assert.ok(existsSync(join(REPO_ROOT, path)), path);
});
