import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { createHandlers } from "../../plugins/calmer/omp/handlers.js";
import { createStamps } from "../../plugins/calmer/omp/stamps.js";
import { bashCall, fakeCtx, makeAccount, textResult } from "./lib/omp-tree.mjs";

const fixture = JSON.parse(readFileSync(new URL("../fixtures/launcher/stamps.json", import.meta.url), "utf8"));
const PATTERN = new RegExp(fixture.pattern);

function handlersFor(portsOf, current) {
  return createHandlers({
    portsOf,
    runHook: async () => {
      if (current().failure === true) throw new Error("the hook failed");
      return current().answer ?? { d: "allow" };
    },
    stamps: createStamps({ client: "omp" }),
    maskHost: {
      run: async () => {
        if (current().failure === true) throw new Error("the masking failed");
        return {};
      },
      abandon: () => undefined,
    },
    escapeReason: (text) => text,
    fallback: () => undefined,
  });
}

function extensionRunner(sandbox) {
  let step = {};
  const handlers = handlersFor(() => ({ account: sandbox.account, home: sandbox.home }), () => step);
  return async (next) => {
    step = next;
    if (next.pause !== undefined) await sleep(next.pause);
    else if (next.event === "pre") await handlers.toolCall(bashCall("ls"), fakeCtx());
    else await handlers.toolResult(textResult("done", { isError: next.isError === true }), fakeCtx());
  };
}

const valueOf = (sandbox, name) => {
  const path = join(sandbox.state, `${name}.omp`);
  return existsSync(path) ? readFileSync(path, "utf8") : null;
};

for (const entry of fixture.cases) {
  test(`stamp fixture ${entry.id}: ${entry.name}`, async (t) => {
    const sandbox = makeAccount(t);
    const run = extensionRunner(sandbox);
    const seen = [];
    const startedAt = Math.floor(Date.now() / 1000);
    for (const step of entry.steps) {
      await run(step);
      if (entry.later !== undefined && step.event !== undefined) seen.push(Number(valueOf(sandbox, entry.later)));
    }
    const endedAt = Math.floor(Date.now() / 1000);
    for (const [name, kind] of Object.entries(entry.expect)) {
      const text = valueOf(sandbox, name);
      if (kind === "absent") {
        assert.equal(text, null, `${name} must be absent`);
        continue;
      }
      assert.match(text, PATTERN, `${name} holds one number`);
      assert.ok(Number(text) >= startedAt && Number(text) <= endedAt, `${name} holds the current time`);
    }
    if (entry.later !== undefined) assert.ok(seen.length === 2 && seen[1] > seen[0], "the later failure overwrote the first");
    assert.deepEqual(readdirSync(sandbox.state).filter((name) => name.endsWith(".tmp")), [], "no temporary file stays");
  });
}

test("a stamp folder that cannot be written never changes a decision and never throws", async (t) => {
  const sandbox = makeAccount(t);
  const unwritable = join(sandbox.state, "hook-pre.omp", "not-a-folder");
  const handlers = handlersFor(() => ({ account: sandbox.account, home: unwritable }), () => ({}));
  assert.equal(await handlers.toolCall(bashCall("ls"), fakeCtx()), undefined);
  assert.equal(await handlers.toolResult(textResult("done"), fakeCtx()), undefined);
});

test("the stamp is the clock in whole seconds, one number and a newline, readable by its owner only", (t) => {
  const sandbox = makeAccount(t);
  createStamps({ client: "omp", now: () => 1_700_000_123_999 }).pre(sandbox.home);
  const path = join(sandbox.state, "hook-pre.omp");
  assert.equal(readFileSync(path, "utf8"), "1700000123\n");
  assert.equal(statSync(path).mode & 0o777, 0o600);
});
