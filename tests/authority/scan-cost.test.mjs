import assert from "node:assert/strict";
import { test } from "node:test";
import { SHELL_TEXT_LIMIT } from "../../plugins/calmer/skills/calmer/scripts/clients/limits.mjs";
import { unresolvedFindings } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide-unresolved.mjs";
import { globQualifier } from "../../plugins/calmer/skills/calmer/scripts/core/authority/glob-qualifier.mjs";
import { holdsSegment } from "../../plugins/calmer/skills/calmer/scripts/core/authority/grouping.mjs";
import { lex } from "../../plugins/calmer/skills/calmer/scripts/core/authority/lexer.mjs";
import { callRewritesRemote } from "../../plugins/calmer/skills/calmer/scripts/core/authority/remote-rewrite.mjs";
import { SCAN_STEP_LIMIT, ScanBudgetError, scanStepsSpent, withScanBudget } from "../../plugins/calmer/skills/calmer/scripts/core/authority/scan-budget.mjs";
import { unwrap } from "../../plugins/calmer/skills/calmer/scripts/core/authority/unwrap.mjs";
import { allLocks, hookWorld } from "../launcher/lib/hook-world.mjs";
import { contextOf } from "./lib/decide-kit.mjs";
import { COST_SHAPES, GH_FLAGS, refused } from "./lib/cost-shapes.mjs";
import { answerOf, measured, shown } from "./lib/hook-steps.mjs";
import { growsLinearly } from "./lib/scan-shapes.mjs";
import { spawnedAnswer, spawnedWorld } from "./lib/spawned-hook.mjs";

const CLIENTS = ["claude", "codex", "omp"];
const SMALL = 4096;
const MIDDLE = 8192;
const LARGE = SHELL_TEXT_LIMIT - 256;

const keyOf = (entry) => JSON.stringify([entry.code, entry.unit, entry.conditional, entry.detail]);
const tripped = (read) => read.steps >= SCAN_STEP_LIMIT && refused(read.answer);
const countingReads = (target, names, tally) => new Proxy(target, { get(from, key, receiver) {
  if (names.test(String(key))) tally.reads += 1;
  return Reflect.get(from, key, receiver);
} });

test("D1198: unwrap lists a reading that the text repeats once, and a reading of each unit once", () => {
  const repeated = unwrap(`echo ${"*(e:x:) ".repeat(400)}`).unresolved;
  assert.equal(new Set(repeated.map(keyOf)).size, repeated.length);
  assert.ok(repeated.some((entry) => entry.code === "unparsable" && entry.conditional === true));
  const nested = unwrap("echo $(echo *(e:x:)) $(echo *(e:x:))").unresolved.filter((entry) => entry.code === "unparsable");
  assert.ok(new Set(nested.map((entry) => entry.unit)).size >= 2);
});

test("D1198: a scan of text in the decision phase is charged to the step budget and stops at the limit", () => {
  const text = "x".repeat(5000);
  const before = scanStepsSpent();
  assert.equal(holdsSegment(text, { rows: [/never-found/], words: ["nothing"] }), false);
  assert.ok(scanStepsSpent() - before >= text.length);
  assert.throws(() => withScanBudget(1000, () => holdsSegment(text, { rows: [/y/] })), ScanBudgetError);
});

test("D1198: an unresolved entry that the decision phase has no steps left to scan is refused, and an entry it finished is not", () => {
  const detail = "echo ".repeat(10_000);
  const entries = Array.from({ length: 400 }, (_, unit) => ({ code: "unparsable", unit, depth: 0, via: "call", detail: `${detail}${unit}`, conditional: true }));
  const findings = unresolvedFindings(entries, contextOf());
  assert.ok(findings.length > 0, "no entry was refused after the budget ran out");
  assert.ok(findings.length < entries.length, "an entry that was scanned in full was refused");
  assert.ok(findings.every((finding) => finding.rule === "unreadable-call" && finding.decision === "ask"));
});

test("D1198: a qualifier group is closed by the first parenthesis after it, without reading the tokens before it", () => {
  const { tokens } = lex(`echo ${"*(e:x:) ".repeat(3000)}`);
  const last = tokens.findLastIndex((token) => token.type === "op" && token.op === "(");
  const tally = { reads: 0 };
  const found = globQualifier(countingReads(tokens, /^\d+$/, tally), last);
  assert.equal(found.evaluates, true);
  assert.ok(tally.reads < 50, `${tally.reads} token reads for one group among ${tokens.length} tokens`);
});

test("D1198: the check for a rewritten remote reads each unit once however many pushes ask for it", () => {
  const { units } = unwrap("alias a='git push';".repeat(300));
  const tally = { reads: 0 };
  const counted = units.map((unit) => countingReads(unit, /^call$/, tally));
  const context = { units: counted };
  for (const unit of counted) assert.equal(callRewritesRemote(unit, context), false);
  assert.ok(tally.reads <= 6 * units.length, `${tally.reads} reads of the call of ${units.length} units`);
});

test("D1199: the upstream guard reads a gh command once however many flags it holds", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  const small = await measured(world, "claude", GH_FLAGS.make(SMALL / 2));
  const large = await measured(world, "claude", GH_FLAGS.make(SMALL));
  assert.ok(refused(small.answer) && refused(large.answer), `${shown(small.answer)} ${shown(large.answer)}`);
  assert.ok(growsLinearly(small, large), `${small.steps} steps at ${small.length} chars, ${large.steps} steps at ${large.length} chars`);
});

test("D1198: every shape gets the right verdict, charges the text that it scans, and grows at most linearly from 4 KiB to the text limit or stops refused at the step limit", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  const offenders = [];
  for (const [name, { make, expected, metered }] of Object.entries(COST_SHAPES)) {
    const small = await measured(world, "claude", make(SMALL));
    if (!expected(small.answer)) {
      offenders.push(`${name} at ${small.length} chars -> ${shown(small.answer)}`);
      continue;
    }
    if (metered && small.steps < small.length) {
      offenders.push(`${name}: ${small.steps} steps for ${small.length} chars, the text it scans is not charged`);
      continue;
    }
    const middle = await measured(world, "claude", make(MIDDLE));
    if (!expected(middle.answer) || !(growsLinearly(small, middle) || tripped(middle))) {
      offenders.push(`${name}: ${small.steps} steps at ${small.length} chars, ${middle.steps} steps at ${middle.length} chars -> ${shown(middle.answer)}`);
      continue;
    }
    const large = await measured(world, "claude", make(LARGE));
    if (!expected(large.answer) || !(growsLinearly(small, large) || tripped(large))) {
      offenders.push(`${name}: ${small.steps} steps at ${small.length} chars, ${large.steps} steps at ${large.length} chars -> ${shown(large.answer)}`);
    }
  }
  assert.deepEqual(offenders, []);
});

test("D1198: every shape gets the right verdict at 8 KiB on Codex and OMP", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  const offenders = [];
  for (const [name, { make, expected }] of Object.entries(COST_SHAPES)) {
    for (const client of ["codex", "omp"]) {
      const command = make(MIDDLE);
      const answer = await answerOf(world, client, command);
      if (!expected(answer)) offenders.push(`${client}: ${name} at ${command.length} chars -> ${shown(answer)}`);
    }
  }
  assert.deepEqual(offenders, []);
});

test("D1198: the hook process gives the right verdict for every shape at the text limit, on one client per shape in turn, inside the hang guard", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  const spawned = spawnedWorld(t, world);
  const offenders = [];
  Object.entries(COST_SHAPES).forEach(([name, { make, expected }], index) => {
    const client = CLIENTS[index % CLIENTS.length];
    const command = make(LARGE);
    const answer = spawnedAnswer(spawned, client, command);
    if (!expected(answer)) offenders.push(`${client}: ${name} at ${command.length} chars -> ${shown(answer)}`);
  });
  assert.deepEqual(offenders, []);
});
