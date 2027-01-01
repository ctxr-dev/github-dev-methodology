import assert from "node:assert/strict";
import { test } from "node:test";
import { capAuthority } from "../../plugins/calmer/skills/calmer/scripts/core/drift/cap.mjs";
import { loadDriftState } from "../../plugins/calmer/skills/calmer/scripts/core/drift/store.mjs";
import { CLIENTS, CONTRACT_ROWS, clientShims, floorOf } from "./lib/client-shims.mjs";
import { SAFE_PATH, composeWorld } from "./lib/compose-world.mjs";

const atFloor = () => Object.fromEntries(CLIENTS.map((client) => [client, floorOf(client)]));
const rowsOf = (client) => CONTRACT_ROWS.filter((row) => row.client === client);
const capOf = (world, client) => capAuthority({ authority: "scoped", loaded: loadDriftState(world.home), rows: rowsOf(client), client });

function driftCheck(t, versions) {
  const { bin, quiet } = clientShims(t, versions);
  const world = composeWorld(t);
  const { exit, out } = world.asProcess(["drift", "check"], { path: `${bin}:${SAFE_PATH}`, env: { TMPDIR: quiet } });
  assert.equal(exit, 0);
  return { world, out };
}

test("a client below its floor reaches the cap through the real drift command", (t) => {
  const { world, out } = driftCheck(t, { ...atFloor(), claude: "2.0.0" });
  assert.doesNotMatch(out, /cannot start/);
  assert.equal(capOf(world, "claude"), "ask");
  assert.equal(capOf(world, "codex"), "scoped");
  assert.equal(capOf(world, "omp"), "scoped");
});

test("clients at their floor are started by the real drift command and cap nothing", (t) => {
  const { world, out } = driftCheck(t, atFloor());
  assert.doesNotMatch(out, /cannot start/);
  for (const client of CLIENTS) assert.equal(capOf(world, client), "scoped");
});

test("a client that is not installed reads as not installed and caps nothing", (t) => {
  const { claude, omp } = atFloor();
  const { world, out } = driftCheck(t, { claude, omp });
  assert.match(out, /codex is not installed/);
  assert.doesNotMatch(out, /cannot start/);
  for (const client of CLIENTS) assert.equal(capOf(world, client), "scoped");
});
