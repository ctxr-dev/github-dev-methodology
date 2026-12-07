import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { driftSource } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/from-drift.mjs";
import { loadRows } from "../../plugins/calmer/skills/calmer/scripts/core/drift/contracts.mjs";
import { loadCopy } from "../../plugins/calmer/skills/calmer/scripts/core/drift/copy.mjs";
import { buildReport } from "../../plugins/calmer/skills/calmer/scripts/core/drift/report.mjs";
import { GROUP_ID } from "../../plugins/calmer/skills/calmer/scripts/core/drift/state.mjs";
import { driftStatePath } from "../../plugins/calmer/skills/calmer/scripts/core/drift/store.mjs";
import { tmpDir } from "../seams/lib/tmp.mjs";

const SKILL = join(dirname(fileURLToPath(import.meta.url)), "../../plugins/calmer/skills/calmer");
const ROWS = loadRows(join(SKILL, "assets", "contracts"));
const COPY = loadCopy(join(SKILL, "assets", "drift-copy"));
const ID = "claude@2.0.1";

const group = (status) => ({ surface: "claude", observed: "2.0.1", last_ok: "2.1.145", status, first_seen: "2026-11-01T00:00:00.000Z", last_seen: "2026-11-02T00:00:00.000Z", seen: 1, rows: { "claude.version": { severity: "broken", cause: "too-old", detail: "version 2.0.1 is older than 2.1.145", output: "claude 2.0.1 (Claude Code)\nline two" } } });

function setUp(t, status = "open", { report = true } = {}) {
  const home = join(tmpDir(t, "ct-drift-"), "home");
  mkdirSync(join(home, "drift"), { recursive: true });
  mkdirSync(dirname(driftStatePath(home)), { recursive: true });
  const state = { v: 2, versions: {}, last_ok: {}, groups: { [ID]: group(status) }, session_checked_at: null };
  writeFileSync(driftStatePath(home), `${JSON.stringify(state)}\n`);
  if (report) writeFileSync(join(home, "drift", "2026-11-02-claude.md"), buildReport({ group: { id: ID, ...group(status) }, rows: ROWS, copy: COPY, now: "2026-11-02T00:00:00.000Z" }));
  return home;
}

test("the group id has the form tool at version", () => {
  assert.equal(GROUP_ID.test("claude@2.0.1"), true);
  for (const bad of ["claude", "../x@1", "x@1/2", "Claude@1"]) assert.equal(GROUP_ID.test(bad), false, bad);
});

test("an open group with its report gives the drift row, the changelog and the redacted output", (t) => {
  const found = driftSource({ home: setUp(t), id: ID, rows: ROWS });
  assert.equal(found.ok, true);
  assert.equal(found.source.kind, "drift");
  assert.equal(found.source.driftId, ID);
  assert.equal(found.source.drift.plain.what, "Calmer asked Claude Code which version it is.");
  assert.equal(found.source.drift.changelog, "https://github.com/anthropics/claude-code/releases");
  assert.equal(found.source.failing.command, "claude --version");
  assert.match(found.source.failing.output, /claude 2\.0\.1 \(Claude Code\)/);
});

test("a resolved group is refused and nothing is read from its report", (t) => {
  const refused = driftSource({ home: setUp(t, "resolved"), id: ID, rows: ROWS });
  assert.equal(refused.ok, false);
  assert.match(refused.reason, /resolved/);
});

test("an unknown group, a bad id, a missing record and a missing report are refused with a next step", (t) => {
  const home = setUp(t);
  assert.match(driftSource({ home, id: "gh@9.9.9", rows: ROWS }).reason, /no drift group/);
  assert.match(driftSource({ home, id: "nonsense", rows: ROWS }).reason, /not a drift group id/);
  assert.match(driftSource({ home: setUp(t, "open", { report: false }), id: ID, rows: ROWS }).reason, /calmer drift report claude@2\.0\.1/);
  assert.match(driftSource({ home: join(tmpDir(t, "ct-drift-none-"), "home"), id: ID, rows: ROWS }).reason, /no drift record/);
});
