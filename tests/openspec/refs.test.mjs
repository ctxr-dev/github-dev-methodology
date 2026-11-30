import assert from "node:assert/strict";
import { test } from "node:test";
import { check, name } from "../tools/openspec/guards/refs.mjs";
import { archivedDeltaPath, deltaPath, deltaText, mainSpecPath, mainSpecText, PURPOSE, requirementText } from "./spec-fixtures.mjs";
import { makeTree } from "./tree-fixtures.mjs";

const TREE = {
  "assets/schemas/status.schema.json": "{}\n",
  "core/ports.mjs": "export {};\n",
  "tests/fixtures/contracts/status.json": JSON.stringify({ cases: [{ id: "in-review" }, { id: "merged", nested: { id: "deep" } }] }),
  "tests/fixtures/contracts/events.jsonl": '{"id":"first"}\n\n{"id":"second"}\n',
  "tests/fixtures/contracts/broken.json": "{nope",
};

const spec = (...bodies) => mainSpecText(bodies.map((body, index) => requirementText(`Rule ${index}`, { body })));
const mainWith = (...bodies) => ({ [mainSpecPath("area/one")]: spec(...bodies) });
const findingsFor = (t, files, options = {}) => check({ root: makeTree(t, { ...TREE, ...files }), ...options });

test("the guard is named refs", () => {
  assert.equal(name, "refs");
});

test("existing files and folders named in a main spec pass", async (t) => {
  const files = mainWith("The system SHALL validate against `assets/schemas/status.schema.json` and read `tests/fixtures/contracts/`, `core/` and `core/ports.mjs`.");
  assert.deepEqual(await findingsFor(t, files), []);
});

test("a missing file or folder named in a main spec fails and names the place", async (t) => {
  const files = mainWith("The system SHALL read `assets/schemas/gone.schema.json`, `tests/fixtures/missing/` and `nothere/`.");
  const findings = await findingsFor(t, files);
  assert.equal(findings.length, 3);
  assert.match(findings[0], /^openspec\/specs\/area\/one\/spec\.md:\d+: path assets\/schemas\/gone\.schema\.json does not exist$/);
  assert.match(findings[1], /path tests\/fixtures\/missing\/ does not exist$/);
  assert.match(findings[2], /path nothere\/ does not exist$/);
});

test("a folder named as a file, or a file named as a folder, does not exist", async (t) => {
  const findings = await findingsFor(t, mainWith("It SHALL read `core/ports.mjs/` and `assets/schemas/status.schema.json/`."));
  assert.equal(findings.length, 2);
});

test("a path in a code fence or in plain prose is not a reference", async (t) => {
  const fenced = "It SHALL hold.\n```\n`assets/gone.json`\n```\nA plain assets/gone.json in prose and a [link](assets/gone.json).";
  assert.deepEqual(await findingsFor(t, mainWith(fenced)), []);
});

test("code spans that are no repo path are ignored", async (t) => {
  const ignored = [
    "owner/repo", "application/json", "core/ports", "refs/replace/<id>", "https://example.com/a.md", "a b/c.md",
    "~/x.json", "$HOME/x.md", "../x.md", "./x/y.md", "/abs/x.md", "commands/validate-release/<slice>.mjs",
    "assets/*.json", "assets/{a,b}.json", "node/22.22.3", "--flag", "calmer pr watch", "core", "Makefile", "v1.2", "LICENSE",
    "permissions.pr", "ctx.ui.confirm", "github.com", "user.name", "process.stdout.write", "tool_input.command", "ratelimit.sqlite",
    ".npmrc", ".githooks", ".env", ".json", ".mjs", ".jsonl", "package.JSON",
  ];
  assert.deepEqual(await findingsFor(t, mainWith(`It SHALL mention ${ignored.map((token) => `\`${token}\``).join(" ")}.`)), []);
});

test("a root file with a known extension is a path: an existing one passes and a missing one fails", async (t) => {
  const files = { "package.json": "{}\n", "README.md": "x\n", ...mainWith("It SHALL read `package.json`, `README.md`, `AGENTS.md`, `single.json`, `app.config.mjs` and `docker-compose.yml`.") };
  const findings = await findingsFor(t, files);
  assert.deepEqual(findings.map((finding) => finding.replace(/^.*?: /, "")), [
    "path AGENTS.md does not exist",
    "path single.json does not exist",
    "path app.config.mjs does not exist",
    "path docker-compose.yml does not exist",
  ]);
});

test("every known root extension is read", async (t) => {
  const names = ["a.json", "a.jsonl", "a.md", "a.mjs", "a.cjs", "a.js", "a.ts", "a.yml", "a.yaml"];
  const findings = await findingsFor(t, mainWith(`It SHALL read ${names.map((name) => `\`${name}\``).join(" ")}.`));
  assert.deepEqual(findings.map((finding) => finding.replace(/^.*?: /, "")), names.map((name) => `path ${name} does not exist`));
});

test("a root folder with a slash is a path and a root file with a slash is not a folder", async (t) => {
  const files = { "package.json": "{}\n", "docs/a.md": "x\n", ...mainWith("It SHALL read `docs/`, `gone/` and `package.json/`.") };
  const findings = await findingsFor(t, files);
  assert.deepEqual(findings.map((finding) => finding.replace(/^.*?: /, "")), ["path gone/ does not exist", "path package.json/ does not exist"]);
});

test("a fixture id at the root is checked like one in a folder", async (t) => {
  const files = { "cases.json": JSON.stringify([{ id: "first" }]), ...mainWith("The case `cases.json#first` SHALL pass and `cases.json#second` SHALL not exist.") };
  const findings = await findingsFor(t, files);
  assert.deepEqual(findings.map((finding) => finding.replace(/^.*?: /, "")), ['fixture cases.json#second: no entry with id "second"']);
});

test("a path counts when its last segment has any letter extension, and a dot folder counts", async (t) => {
  const findings = await findingsFor(t, mainWith("It SHALL read `core/a.b.unknown` and `.hidden/x.cfg`."));
  assert.deepEqual(findings.map((finding) => finding.replace(/^.*?: /, "")), [
    "path core/a.b.unknown does not exist",
    "path .hidden/x.cfg does not exist",
  ]);
});

test("an extension-less path with a trailing slash is a folder reference, and a dot folder counts", async (t) => {
  const files = { ".github/workflows/ci.yml": "x\n", ...mainWith("It SHALL read `.github/workflows/ci.yml` and `.github/gone/`.") };
  const findings = await findingsFor(t, files);
  assert.deepEqual(findings.map((finding) => finding.replace(/^.*?: /, "")), ["path .github/gone/ does not exist"]);
});

test("a fixture id that is in the fixture file passes, at any depth and in a JSONL file", async (t) => {
  const refs = ["tests/fixtures/contracts/status.json#in-review", "tests/fixtures/contracts/status.json#deep", "tests/fixtures/contracts/events.jsonl#second"];
  assert.deepEqual(await findingsFor(t, mainWith(`The cases ${refs.map((ref) => `\`${ref}\``).join(", ")} SHALL pass.`)), []);
});

test("a fixture id that is not in the fixture file, or a fixture file that is missing or broken, fails", async (t) => {
  const findings = await findingsFor(t, mainWith(
    "`tests/fixtures/contracts/status.json#absent` and `tests/fixtures/contracts/nope.json#x` and `tests/fixtures/contracts/broken.json#x`.",
  ));
  assert.equal(findings.length, 3);
  assert.match(findings[0], /fixture tests\/fixtures\/contracts\/status\.json#absent: no entry with id "absent"/);
  assert.match(findings[1], /fixture tests\/fixtures\/contracts\/nope\.json#x: tests\/fixtures\/contracts\/nope\.json does not exist/);
  assert.match(findings[2], /fixture tests\/fixtures\/contracts\/broken\.json#x: tests\/fixtures\/contracts\/broken\.json is not valid JSON/);
});

test("a hash on a non-JSON path is an anchor: the path is checked and the anchor is not", async (t) => {
  const files = { "docs/there.md": "# Title\n", ...mainWith("See `docs/there.md#no-such-heading` and `docs/gone.md#section`.") };
  const findings = await findingsFor(t, files);
  assert.deepEqual(findings.map((finding) => finding.replace(/^.*?: /, "")), ["path docs/gone.md does not exist"]);
});

test("a hash with no id after it is a plain path reference", async (t) => {
  assert.deepEqual(await findingsFor(t, mainWith("See `assets/schemas/status.schema.json#`.")), []);
  assert.equal((await findingsFor(t, mainWith("See `assets/schemas/gone.schema.json#`."))).length, 1);
});

test("every main spec is checked", async (t) => {
  const files = { ...mainWith("`assets/gone-a.json`"), [mainSpecPath("area/two")]: spec("`assets/gone-b.json`") };
  const findings = await findingsFor(t, files);
  assert.equal(findings.length, 2);
  assert.match(findings[1], /^openspec\/specs\/area\/two\/spec\.md:/);
});

test("an active change is not checked, so it may list the paths it will create", async (t) => {
  const delta = deltaText({ purpose: PURPOSE, added: [requirementText("New", { body: "It SHALL write `assets/new/created-later.json`." })] });
  assert.deepEqual(await findingsFor(t, { [deltaPath("alpha", "area/one")]: delta }), []);
});

test("inside archive the change's own delta is checked as well, and no other change", async (t) => {
  const bad = deltaText({ purpose: PURPOSE, added: [requirementText("New", { body: "It SHALL write `assets/new/created-later.json`." })] });
  const files = { [deltaPath("alpha", "area/one")]: bad, [deltaPath("beta", "area/two")]: bad };
  const findings = await findingsFor(t, files, { change: "alpha" });
  assert.equal(findings.length, 1);
  assert.match(findings[0], /^openspec\/changes\/alpha\/specs\/area\/one\/spec\.md:\d+: path assets\/new\/created-later\.json does not exist$/);
});

test("the change's delta and the main specs are both checked inside archive", async (t) => {
  const files = { ...mainWith("`assets/gone-main.json`"), [deltaPath("alpha", "area/two")]: deltaText({ purpose: PURPOSE, added: [requirementText("New", { body: "`assets/gone-delta.json`" })] }) };
  assert.equal((await findingsFor(t, files, { change: "alpha" })).length, 2);
});

test("archived changes are not checked and a change that does not exist is a finding", async (t) => {
  const archived = { [archivedDeltaPath("old", "area/one")]: deltaText({ purpose: PURPOSE, added: [requirementText("Old", { body: "`assets/gone.json`" })] }) };
  assert.deepEqual(await findingsFor(t, archived), []);
  assert.deepEqual(await findingsFor(t, archived, { change: "ghost" }), ["openspec/changes/ghost does not exist"]);
});

test("a tree without any main spec passes", async (t) => {
  assert.deepEqual(await findingsFor(t, {}), []);
});
