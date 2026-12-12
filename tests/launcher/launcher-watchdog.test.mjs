import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import * as handlerModule from "../../plugins/calmer/omp/handlers.js";
import { REASONS } from "../../plugins/calmer/skills/calmer/scripts/clients/reasons.mjs";
import { bashCall, fakeCtx } from "./lib/omp-tree.mjs";
import { SHELLS, copyProduct, makeAccount, pointAtAccount, runLauncher, shortenWatchdog, stamp, stubNode } from "./lib/sandbox.mjs";

const CLIENTS = ["claude", "codex", "omp"];
let product;
let launcher;
before(() => {
  product = copyProduct();
  launcher = pointAtAccount(product.plugin, join(product.root, "placeholder"));
});
after(() => product.drop());

function stuckJudge() {
  const made = makeAccount(product.root, { record: null });
  const node = stubNode(product.root, "exec sleep 3600");
  writeFileSync(join(made.state, "node-path"), `${node}\n`);
  const path = join(product.plugin, "skills", "calmer", "scripts", "clients", `launcher-${made.account.split("-").pop()}.sh`);
  writeFileSync(path, readFileSync(launcher, "utf8").replace(/^account=.*$/m, `account=${made.account}`), { mode: 0o755 });
  shortenWatchdog(path, 1);
  return { ...made, launcher: path };
}

for (const shell of SHELLS) {
  for (const client of CLIENTS) {
    test(`a check that the watchdog stops is denied as too slow on ${client} under ${shell} and is never allowed`, () => {
      const made = stuckJudge();
      const result = runLauncher({ launcher: made.launcher, shell, args: ["--client", client], input: "{}" });
      assert.deepEqual([result.signal, result.status, result.stderr], [null, 0, ""]);
      const answer = JSON.parse(result.stdout).hookSpecificOutput;
      assert.deepEqual([answer.hookEventName, answer.permissionDecision, answer.permissionDecisionReason], ["PreToolUse", "deny", REASONS.tooSlow]);
      assert.match(stamp(made.state, `hook-failed.${client}`), /^\d+$/);
      assert.equal(stamp(made.state, `hook-pre.${client}`), null);
    });
  }
}

test("a check that the watchdog stops is refused with exit 2 and the too-slow reason in the exit-2 form", () => {
  const made = stuckJudge();
  const result = runLauncher({ launcher: made.launcher, args: ["--client", "codex", "--deny-form", "exit2"], input: "{}" });
  assert.deepEqual([result.signal, result.status, result.stdout, result.stderr], [null, 2, "", `calmer: ${REASONS.tooSlow}\n`]);
  assert.match(stamp(made.state, "hook-failed.codex"), /^\d+$/);
});

test("the launcher answers a stopped check with the words of the too-slow reason of the node side", () => {
  assert.ok(readFileSync(launcher, "utf8").includes(REASONS.tooSlow));
});

test("the OMP extension uses the too-slow reason for a check that outlives its watchdog", () => {
  assert.equal(handlerModule.TOO_SLOW_REASON, REASONS.tooSlow);
});

test("a check on OMP that outlives the watchdog blocks the call with the too-slow reason and is never allowed", async () => {
  const failed = [];
  const handlers = handlerModule.createHandlers({
    portsOf: () => ({ home: "/home/x" }),
    runHook: () => new Promise(() => {}),
    stamps: { failed: (home) => failed.push(home), pre() {}, doctor() {}, post() {} },
    maskHost: { run: async () => ({}), abandon() {} },
    escapeReason: (reason) => reason,
    fallback: () => ({ block: true, reason: "fallback" }),
    watchdogMs: 20,
  });
  assert.deepEqual(await handlers.toolCall(bashCall("git push origin feat/x"), fakeCtx()), { block: true, reason: REASONS.tooSlow });
  assert.deepEqual(failed, ["/home/x"]);
});
