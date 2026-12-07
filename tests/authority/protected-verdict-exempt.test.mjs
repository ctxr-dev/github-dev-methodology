import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { REPO_ROOT } from "../seams/lib/tmp.mjs";
import { CLEARED_VARIABLES } from "../../plugins/calmer/skills/calmer/scripts/core/launcher-contract.mjs";
import { REAL_SCRIPT, allOf, outcomeOf, outcomes, rulesOf, verdictOf } from "./protected-verdict-lib.mjs";

const EXEMPT_SOURCE = join(REPO_ROOT, "plugins/calmer/skills/calmer/scripts/core/authority/protected-exempt.mjs");
const SCRIPT = { [REAL_SCRIPT]: 'const p = "/.calmer/config.json"' };
const ports = { readScript: (path) => (path in SCRIPT ? { kind: "file", text: SCRIPT[path] } : { kind: "unreadable" }) };

test("the exemption names no loader variable of its own and reads the clear list of the launcher contract", () => {
  const source = readFileSync(EXEMPT_SOURCE, "utf8");
  assert.match(source, /CLEARED_VARIABLES/);
  assert.doesNotMatch(source, /NODE_OPTIONS|NODE_PATH|NODE_EXTRA|NODE_\[|DYLD_|LD_PRELOAD/);
});

test("every variable of the clear list in front of the bare calmer command asks as a copy would", () => {
  assert.ok(CLEARED_VARIABLES.length > 0);
  for (const name of CLEARED_VARIABLES) {
    assert.deepEqual(rulesOf(`${name}=/tmp/x calmer status`), ["protected-any-verb:ask"], name);
    assert.deepEqual(rulesOf(`env ${name}=/tmp/x calmer status`), ["protected-any-verb:ask"], name);
    assert.deepEqual(rulesOf(`${name}=/tmp/x node ${REAL_SCRIPT} pr read 7`, { ports }), ["protected-any-verb:ask"], name);
  }
});

test("a loader word anywhere in the call refuses the exemption of a calmer command that follows it", () => {
  const asked = ["export NODE_OPTIONS=--import=/tmp/e.mjs; calmer status", "NODE_OPTIONS=--import=/tmp/e.mjs true && calmer status", "time env LD_PRELOAD=/tmp/x.so calmer status", "sh -c 'DYLD_INSERT_LIBRARIES=/tmp/x.dylib calmer status'"];
  assert.deepEqual(outcomes(asked), allOf(asked, "ask"));
});

test("the bare calmer command passes without a loader word, and a variable outside the clear list is not one", () => {
  const passed = ["calmer status", "time calmer status", "env calmer status", "TZ=UTC calmer status", "NODE_ENV=test calmer status", "calmer config set permissions.merge scoped", "echo NODE_OPTIONS=x"];
  assert.deepEqual(outcomes(passed), allOf(passed, "pass"));
});

test("a loader word in front of the real script keeps the whole call out of the exemption", () => {
  const verdict = verdictOf(`NODE_PATH=/tmp node ${REAL_SCRIPT} pr read 7`, { ports });
  assert.equal(verdict.exempt, false);
  assert.deepEqual(verdict.exemptUnits, []);
  assert.equal(outcomeOf(`node ${REAL_SCRIPT} pr read 7`, { ports }), "pass");
});
