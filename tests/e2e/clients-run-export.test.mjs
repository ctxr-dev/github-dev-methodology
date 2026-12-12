import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { EXIT, main } from "../../e2e/clients/run.mjs";

async function runIn(root, state) {
  const written = { out: "", err: "" };
  const proved = [];
  const code = await main([], {
    ps: "/bin/ps",
    ancestor: () => null,
    env: { GATE_STATE_DIR: state },
    root,
    out: (text) => (written.out += text),
    err: (text) => (written.err += text),
    prove: async ({ client }) => {
      proved.push(client);
      return { client, version: "1", checks: [{ name: "the deny reached the model", ok: true }] };
    },
  });
  return { code, written, proved };
}

test("in a folder that is not a git checkout, as in the export of the check, the run is not ready: exit 3, no client starts, nothing is written", async () => {
  const root = mkdtempSync(join(tmpdir(), "e2e-clients-export-"));
  const state = mkdtempSync(join(tmpdir(), "e2e-clients-state-"));
  try {
    const { code, written, proved } = await runIn(root, state);
    assert.equal(code, EXIT.notRun);
    assert.deepEqual(proved, []);
    assert.match(written.err.split("\n")[0], /not a git repository/);
    assert.equal(written.out, "");
    assert.deepEqual(readdirSync(state), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(state, { recursive: true, force: true });
  }
});
