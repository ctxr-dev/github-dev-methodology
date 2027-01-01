import assert from "node:assert/strict";
import { test } from "node:test";
import { allLocks, hookWorld } from "../launcher/lib/hook-world.mjs";
import { reasonOfCopy } from "./lib/copy-kit.mjs";
import { answerOf } from "./lib/hook-steps.mjs";

const CLIENTS = ["claude", "codex", "omp"];
const EXPORTS = ["export HOME=$(mktemp -d) && npm test", "export XDG_CONFIG_HOME=/tmp/c && make test", "declare -x GIT_DIR=/x && ls", "export GIT_CONFIG_COUNT=1"];
const PREFIX_FORMS = ["HOME=/tmp/x npm test", "XDG_CONFIG_HOME=/tmp/c make test"];

test("RV-1275: an export of a settings word is denied on every client with the reason that names the prefix form", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  const expected = reasonOfCopy("RV-1275", "git-env-word");
  assert.match(expected, /HOME=\/tmp\/x npm test/);
  assert.ok(!expected.includes("this git call"), expected);
  for (const client of CLIENTS) {
    for (const call of EXPORTS) {
      const answer = await answerOf(world, client, call);
      assert.equal(answer.d, "deny", `${client}: ${call}: ${answer.r}`);
      assert.equal(answer.r, expected, `${client}: ${call}`);
    }
  }
});

test("RV-1275: the prefix form that the reason names stays allowed on every client", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  for (const client of CLIENTS) {
    for (const call of PREFIX_FORMS) {
      const answer = await answerOf(world, client, call);
      assert.equal(answer.d, "allow", `${client}: ${call}: ${answer.r}`);
    }
  }
});
