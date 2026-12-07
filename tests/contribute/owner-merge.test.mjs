import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { bufferIo } from "../tools/gate/cli.mjs";
import { expandBraces, ownerMergeHits } from "../tools/gate/owner-merge.mjs";
import { writeSection } from "../tools/gate/record.mjs";
import { CHECK_STEPS } from "../tools/gate/verify.mjs";
import { checkoutModule, git, makeRepo, put, tempDir } from "../gate/helpers.mjs";
import { ROOT } from "../canary/harness.mjs";

const SKILL = "plugins/calmer/skills/calmer";
const CONTRIBUTE_CORE = `${SKILL}/scripts/core/contribute/**`;
const CONTRIBUTE_ASSETS = `${SKILL}/assets/contribute/**`;
const OUTBOUND_TEXT_CONTROLS = [
  `${SKILL}/scripts/core/posted-text.mjs`,
  `${SKILL}/assets/posted/**`,
  `${SKILL}/scripts/core/text-classes.mjs`,
  `${SKILL}/assets/data/unicode/unicode-classes.json`,
  `${SKILL}/scripts/core/preview.mjs`,
  CONTRIBUTE_CORE,
  CONTRIBUTE_ASSETS,
  `${SKILL}/assets/registry/copy/**`,
];
const LOCK_AND_HOOK_CODE = [
  `${SKILL}/scripts/core/authority/**`,
  `${SKILL}/assets/guard/**`,
  `${SKILL}/assets/contracts/clients.json`,
  `${SKILL}/scripts/core/launcher-contract.mjs`,
  `${SKILL}/scripts/clients/launcher.sh`,
  "plugins/calmer/hooks/**",
  "plugins/calmer/omp/**",
];

const list = () => JSON.parse(readFileSync(join(ROOT, "openspec/ownership/_lists.json"), "utf8")).ownerMerge;

function sampleOf(entry) {
  return expandBraces(entry)[0].replace(/\/\*\*$/, "/sample.mjs").replace(/\*\*/g, "deep/sample.mjs").replace(/\*/g, "sample");
}

const samplesOf = (patterns) => patterns.map((pattern) => ({ pattern, path: sampleOf(pattern) }));
const uncovered = (patterns, entries) => entries.filter((entry) => !patterns.includes(entry));

test("every entry of the outbound-text controls is on the owner-merge list", () => {
  assert.deepEqual(uncovered(list(), OUTBOUND_TEXT_CONTROLS), []);
});

test("every entry of the lock and hook code is on the owner-merge list", () => {
  assert.deepEqual(uncovered(list(), LOCK_AND_HOOK_CODE), []);
});

test("a sample path of every entry of the list is a hit of that entry", () => {
  for (const { pattern, path } of samplesOf(list())) assert.deepEqual(ownerMergeHits([pattern], [path]), [path], `${pattern} -> ${path}`);
});

test("the contribute core and assets are hit by any file below them", () => {
  const paths = [`${SKILL}/scripts/core/contribute/send.mjs`, `${SKILL}/scripts/core/contribute/deep/er.mjs`, `${SKILL}/assets/contribute/pr.md`, `${SKILL}/assets/contribute/copy.json`];
  assert.deepEqual(ownerMergeHits(list(), paths), paths);
});

test("the contribute command and its tests are not owner-merged by accident", () => {
  assert.deepEqual(ownerMergeHits(list(), [`${SKILL}/scripts/commands/contribute.mjs`, "tests/contribute/owner-merge.test.mjs"]), []);
});

test("a list without the contribute entries misses them, so the check bites", () => {
  const without = list().filter((entry) => entry !== CONTRIBUTE_CORE && entry !== CONTRIBUTE_ASSETS);
  assert.deepEqual(uncovered(without, [CONTRIBUTE_CORE, CONTRIBUTE_ASSETS]), [CONTRIBUTE_CORE, CONTRIBUTE_ASSETS]);
  assert.deepEqual(ownerMergeHits(without, [`${SKILL}/scripts/core/contribute/send.mjs`, `${SKILL}/assets/contribute/pr.md`]), []);
});

function outsidePullRequest(path) {
  const repo = makeRepo({ ownerMerge: list() });
  git(repo.root, "push", "-q", "--no-verify", "origin", "main");
  git(repo.root, "checkout", "-q", "-b", "feat/outside");
  put(repo.root, path, "export const changed = true;\n");
  repo.commit("the outside change");
  return repo;
}

async function mergeOutside(repo, { isCrossRepository = false, branch = "feat/outside" } = {}) {
  const calls = [];
  const view = { headRefOid: repo.head(), headRefName: branch, baseRefName: "main", isCrossRepository };
  const gh = (args) => {
    calls.push(args);
    return args[1] === "view" ? JSON.stringify(view) : "merged\n";
  };
  const io = bufferIo({ env: { GATE_ACCOUNT_HOME: repo.account }, cwd: repo.root });
  const { main } = await checkoutModule(repo, "merge.mjs");
  const code = await main(["7"], io, { gh, bootstrapCheck: () => [] });
  return { code, io, mergeCalls: calls.filter((args) => args[1] === "merge") };
}

for (const entry of [...OUTBOUND_TEXT_CONTROLS, ...LOCK_AND_HOOK_CODE]) {
  const path = sampleOf(entry);
  test(`a pull request that edits ${path} makes merge exit 4 and merges nothing`, async () => {
    const { code, io, mergeCalls } = await mergeOutside(outsidePullRequest(path));
    assert.equal(code, 4);
    assert.match(io.stderr(), /merged by the owner/);
    assert.ok(io.stderr().includes(path), io.stderr());
    assert.equal(mergeCalls.length, 0);
  });
}

test("a pull request from a fork exits 4 whatever it edits", async () => {
  const { code, io, mergeCalls } = await mergeOutside(outsidePullRequest("src/app.mjs"), { isCrossRepository: true });
  assert.equal(code, 4);
  assert.match(io.stderr(), /comes from a fork and is merged by the owner/);
  assert.equal(mergeCalls.length, 0);
});

const passing = (name) => ({ name, total: 3, failed: 0, skipped: 0 });

const recordIn = (repo, state) => writeSection({
  cwd: repo.root, commit: repo.head(), state, section: "check", entries: CHECK_STEPS.map(passing), env: {},
});

const stateOfAnotherAccount = (repo) => join(tempDir("contributor-account-"), ".calmer", "repos", repo.identity.host, repo.identity.owner, repo.identity.repo);

test("a record of the head that sits in the contributor's account is not trusted: the merge asks for the maintainer's own and merges nothing", async () => {
  const repo = outsidePullRequest("src/app.mjs");
  recordIn(repo, stateOfAnotherAccount(repo));
  const { code, io, mergeCalls } = await mergeOutside(repo, { branch: "feat/x" });
  assert.equal(code, 1);
  assert.match(io.stderr(), /no record covers the head/);
  assert.equal(mergeCalls.length, 0);
});

test("the same head with a record in the maintainer's own account is merged, so the refusal above is about whose record it is", async () => {
  const repo = outsidePullRequest("src/app.mjs");
  recordIn(repo, repo.state);
  const { code, io, mergeCalls } = await mergeOutside(repo, { branch: "feat/x" });
  assert.equal(code, 0, io.stderr());
  assert.equal(mergeCalls.length, 1);
});
