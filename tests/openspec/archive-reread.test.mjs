import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { archive } from "../tools/openspec/archive.mjs";
import {
  addChange, ALPHA_DELTA, AMEND_DELTA, BETA_DELTA, commitAll, fakeOpenspec, git, refusal, REMOVE_DELTA, setup, T2,
} from "./archive-sandbox.mjs";

const WAVE_ONE = { capabilities: [], prefixes: [], wave: 1, needs: [] };

async function archiveAlphaThenAdd(change, delta, fakeMode) {
  const { root, options } = setup();
  await archive({ ...options("alpha"), openspecBin: fakeOpenspec().bin });
  addChange(root, change, { deltas: { "process/alpha": delta }, ownership: WAVE_ONE });
  commitAll(root);
  const faulty = fakeOpenspec({ mode: fakeMode });
  return { root, attempt: archive({ ...options(change, { now: () => T2 }), openspecBin: faulty.bin }) };
}

function assertRestored(root) {
  assert.equal(git(root, "status", "--porcelain", "--untracked-files=all"), "");
  assert.ok(!existsSync(join(root, "openspec/receipts")) || git(root, "ls-files", "openspec/receipts") !== "");
}

test("a binary that skips the specs is caught by the re-read", async () => {
  const { options } = setup({ fake: { mode: "skip-specs" } });
  assert.match(await refusal(archive(options("alpha"))), /specs: process\/alpha: the ADDED requirement "Alpha" is not in the main spec/);
});

test("a binary that changes an added block is caught by the byte comparison", async () => {
  const { options } = setup({ fake: { mode: "corrupt" } });
  assert.match(await refusal(archive(options("alpha"))), /specs: process\/alpha: the ADDED requirement "Alpha" differs from the delta/);
});

test("a binary that leaves the old text of a modified requirement is caught", async () => {
  const { attempt } = await archiveAlphaThenAdd("amend-alpha-1", AMEND_DELTA, "skip-specs");
  assert.match(await refusal(attempt), /specs: process\/alpha: the MODIFIED requirement "Alpha" is not in the main spec|differs from the delta/);
});

test("a binary that keeps a removed requirement is caught", async () => {
  const { attempt } = await archiveAlphaThenAdd("drop-alpha-1", REMOVE_DELTA, "keep-removed");
  assert.match(await refusal(attempt), /specs: process\/alpha: the REMOVED requirement "Alpha" is still in the main spec/);
});

test("a refusal after the binary ran restores the openspec tree and writes no receipt", async () => {
  for (const fake of [{ mode: "skip-specs" }, { mode: "corrupt" }, { mode: "fail-midway" }, { mode: "no-move" }]) {
    const { root, options } = setup({ fake });
    await refusal(archive(options("alpha")));
    assertRestored(root);
    assert.ok(existsSync(join(root, "openspec/changes/alpha/proposal.md")), fake.mode);
    assert.ok(!existsSync(join(root, "openspec/specs/process")), fake.mode);
    assert.ok(!existsSync(join(root, "openspec/receipts")), fake.mode);
  }
});

test("a failing openspec archive reports its output", async () => {
  const { options } = setup({ fake: { mode: "fail" } });
  const message = await refusal(archive(options("alpha")));
  assert.match(message, /archive: openspec archive alpha --yes failed \(exit 1\)/);
  assert.match(message, /Aborted\. No files were changed\./);
});

test("a binary that exits 0 and leaves no archived folder is refused", async () => {
  const { options } = setup({ fake: { mode: "no-move" } });
  assert.match(await refusal(archive(options("alpha"))), /archive: openspec archive alpha --yes exited 0 and left no archived folder for alpha/);
});

test("a binary that alters the archived delta files is caught by the receipts check and the receipt is rolled back", async () => {
  const { root, options } = setup({ fake: { mode: "touch-delta" } });
  assert.match(await refusal(archive(options("alpha"))), /receipts: receipt alpha: the digest of the delta files differs from the archived files/);
  assertRestored(root);
  assert.ok(!existsSync(join(root, "openspec/receipts")));
  assert.ok(existsSync(join(root, "openspec/changes/alpha/specs/process/alpha/spec.md")));
});

test("a rollback that cannot run is reported with the way to restore by hand", async () => {
  const { options } = setup({ fake: { mode: "corrupt", breakGit: true } });
  const message = await refusal(archive(options("alpha")));
  assert.match(message, /specs: process\/alpha: the ADDED requirement "Alpha" differs from the delta/);
  assert.match(message, /restore: git restore --source=HEAD --staged --worktree -- openspec failed/);
  assert.match(message, /restore openspec\/ by hand/);
});

test("the receipt is written when the re-read passes and not when it fails", async () => {
  const failing = setup({ fake: { mode: "corrupt" } });
  await refusal(archive(failing.options("alpha")));
  const passing = setup();
  await archive(passing.options("alpha"));
  assert.ok(!existsSync(join(failing.root, "openspec/receipts/alpha.json")));
  assert.ok(existsSync(join(passing.root, "openspec/receipts/alpha.json")));
});

test("a merged spec that fails the strict validation is refused and the tree is restored", async () => {
  const { root, options } = setup({ fake: { specValidateExit: 1 } });
  assert.match(
    await refusal(archive(options("alpha"))),
    /specs: openspec validate process\/alpha --strict --type spec failed \(exit 1\)/,
  );
  assertRestored(root);
  assert.ok(existsSync(join(root, "openspec/changes/alpha/proposal.md")));
  assert.ok(!existsSync(join(root, "openspec/specs/process")));
  assert.ok(!existsSync(join(root, "openspec/receipts")));
});

test("each capability of the delta is validated once, strictly, after the archive", async () => {
  const deltas = { "process/alpha": ALPHA_DELTA, "process/beta": BETA_DELTA };
  const { openspec, options } = setup({ changes: { alpha: { deltas } } });
  await archive(options("alpha"));
  const calls = openspec.calls();
  assert.deepEqual(calls.slice(calls.findIndex((call) => call[0] === "archive") + 1), [
    ["validate", "process/alpha", "--strict", "--type", "spec"],
    ["validate", "process/beta", "--strict", "--type", "spec"],
  ]);
});

test("a re-read failure is reported without validating the merged specs", async () => {
  const { openspec, options } = setup({ fake: { mode: "corrupt", specValidateExit: 1 } });
  const message = await refusal(archive(options("alpha")));
  assert.match(message, /specs: process\/alpha: the ADDED requirement "Alpha" differs from the delta/);
  assert.ok(!message.includes("--type spec"));
  assert.ok(!openspec.calls().some((call) => call.at(-1) === "spec"));
});
