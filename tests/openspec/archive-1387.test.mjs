import assert from "node:assert/strict";
import { readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { archive } from "../tools/openspec/archive.mjs";
import { check as checkDisjoint } from "../tools/openspec/guards/disjoint.mjs";
import { recordBase } from "../tools/openspec/guards/fingerprint.mjs";
import {
  addChange, commitAll, git, modifyAlphaDelta, readText, refusal, setup, T2, T3,
} from "./archive-sandbox.mjs";
import { put } from "./chain-fixtures.mjs";

const FINGERPRINT = pathToFileURL(fileURLToPath(new URL("../tools/openspec/guards/fingerprint.mjs", import.meta.url))).href;
const AMEND_OWNERSHIP = { capabilities: [], prefixes: [], wave: 1, needs: ["alpha"] };
const FIRST_TEXT = "The system SHALL alpha and log.";
const SECOND_TEXT = "The system SHALL alpha and then rest.";
const MAIN_SPEC = "openspec/specs/process/alpha/spec.md";

function filesUnder(root, dir) {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    return entry.isDirectory() ? filesUnder(root, path) : [path];
  });
}

function takeOutOfTree(root, change) {
  const paths = [...filesUnder(root, `openspec/changes/${change}`), `openspec/ownership/${change}.json`];
  const saved = paths.map((path) => [path, readText(root, path)]);
  rmSync(join(root, "openspec/changes", change), { recursive: true });
  rmSync(join(root, "openspec/ownership", `${change}.json`));
  return () => saved.forEach(([path, text]) => put(root, path, text));
}

function writeAmend(root, change, text) {
  addChange(root, change, { deltas: { "process/alpha": modifyAlphaDelta(text) }, ownership: AMEND_OWNERSHIP });
  recordBase({ root, change });
}

async function archivedAlpha({ withFingerprint }) {
  const { root, stubs, options } = setup();
  if (withFingerprint) writeFileSync(join(stubs.dir, "fingerprint.mjs"), `export * from ${JSON.stringify(FINGERPRINT)};\n`);
  put(root, "openspec/ownership/_lists.json", `${JSON.stringify({ handoff: [], ownerMerge: [] })}\n`);
  commitAll(root);
  await archive(options("alpha"));
  commitAll(root);
  return { root, options };
}

async function secondAmendWrittenBeforeTheFirstWasArchived({ withFingerprint }) {
  const { root, options } = await archivedAlpha({ withFingerprint });
  writeAmend(root, "amend-alpha-1", FIRST_TEXT);
  writeAmend(root, "amend-alpha-2", SECOND_TEXT);
  const bringBack = takeOutOfTree(root, "amend-alpha-2");
  commitAll(root);
  await archive(options("amend-alpha-1", { now: () => T2 }));
  commitAll(root);
  bringBack();
  commitAll(root);
  return { root, options, second: () => archive(options("amend-alpha-2", { now: () => T3 })) };
}

test("disjoint blocks two active changes that modify one requirement", async () => {
  const { root } = await archivedAlpha({ withFingerprint: false });
  writeAmend(root, "amend-alpha-1", FIRST_TEXT);
  writeAmend(root, "amend-alpha-2", SECOND_TEXT);
  const findings = await checkDisjoint({ root });
  assert.match(findings.join("\n"), /requirement "Alpha" is named twice in the active changes/);
});

test("disjoint passes a delta written before another change archived, so only the fingerprint can stop it", async () => {
  const { root } = await secondAmendWrittenBeforeTheFirstWasArchived({ withFingerprint: false });
  assert.deepEqual(await checkDisjoint({ root }), []);
});

test("without the fingerprint guard the second change to archive silently overwrites the first", async () => {
  const { root, second } = await secondAmendWrittenBeforeTheFirstWasArchived({ withFingerprint: false });
  await second();
  assert.ok(readText(root, MAIN_SPEC).includes(SECOND_TEXT));
  assert.ok(!readText(root, MAIN_SPEC).includes(FIRST_TEXT));
});

test("with the fingerprint guard the second change is refused and the first edit stays", async () => {
  const { root, second } = await secondAmendWrittenBeforeTheFirstWasArchived({ withFingerprint: true });
  const message = await refusal(second());
  assert.match(message, /fingerprint: openspec\/changes\/amend-alpha-2\/specs\/process\/alpha\/spec\.md:3: MODIFIED target "Alpha" changed in the main spec after base\.json recorded it/);
  assert.ok(readText(root, MAIN_SPEC).includes(FIRST_TEXT));
  assert.ok(!readText(root, MAIN_SPEC).includes(SECOND_TEXT));
  assert.equal(git(root, "status", "--porcelain", "--untracked-files=all"), "");
});

test("recording the base again after the first archive lets the second change through", async () => {
  const { root, options, second } = await secondAmendWrittenBeforeTheFirstWasArchived({ withFingerprint: true });
  await refusal(second());
  recordBase({ root, change: "amend-alpha-2" });
  commitAll(root);
  await archive(options("amend-alpha-2", { now: () => T3 }));
  assert.ok(readText(root, MAIN_SPEC).includes(SECOND_TEXT));
});

test("a change that modifies a requirement and has no base.json is refused by the archive", async () => {
  const { root, options } = await archivedAlpha({ withFingerprint: true });
  addChange(root, "amend-alpha-1", { deltas: { "process/alpha": modifyAlphaDelta(FIRST_TEXT) }, ownership: AMEND_OWNERSHIP });
  commitAll(root);
  const message = await refusal(archive(options("amend-alpha-1", { now: () => T2 })));
  assert.match(message, /fingerprint: .*MODIFIED target "Alpha" has no fingerprint in openspec\/changes\/amend-alpha-1\/base\.json/);
});
