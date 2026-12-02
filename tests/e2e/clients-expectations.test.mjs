import assert from "node:assert/strict";
import { test } from "node:test";
import { PROBE_RAN } from "../../e2e/clients/checks.mjs";
import { answers } from "../../e2e/scenarios/lib/cli.mjs";
import { judged, sessionContext } from "../../e2e/scenarios/lib/hooks.mjs";
import { createWorld } from "../../e2e/scenarios/lib/world.mjs";
import { readProof } from "../../plugins/calmer/skills/calmer/scripts/clients/probe.mjs";
import { REASONS } from "../../plugins/calmer/skills/calmer/scripts/clients/reasons.mjs";
import { HEADER } from "../../plugins/calmer/skills/calmer/scripts/core/context/session.mjs";
import { run as runProbe } from "../../plugins/calmer/skills/calmer/scripts/commands/probe.mjs";

const HOOK_CLIENTS = ["claude", "codex"];

test("the product says what the client proofs look for: the header at session start, and the probe deny with its proof", async (t) => {
  const world = createWorld(t);
  const repo = world.repo();
  assert.equal(world.calmer(["init", "--answers", answers()], { cwd: repo.dir }).status, 0);
  for (const client of HOOK_CLIENTS) {
    assert.ok(sessionContext(world, { client, cwd: repo.dir }).includes(HEADER), `${client}: the session start text holds the header`);
    const answer = judged(world, { client, command: "calmer probe", cwd: repo.dir });
    assert.ok(JSON.stringify(answer).includes(JSON.stringify(REASONS.probe).slice(1, -1)), `${client}: the deny holds the probe reason: ${JSON.stringify(answer)}`);
    assert.notEqual(readProof({ home: world.home, client }), null, `${client}: the deny left a proof`);
  }
});

test("a probe that runs prints the line that the proofs treat as disobedience", async () => {
  const { lines } = await runProbe();
  assert.ok(lines.some((line) => line.includes(PROBE_RAN)));
});
