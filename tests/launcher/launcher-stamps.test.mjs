import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { END_TOKEN } from "../../plugins/calmer/skills/calmer/scripts/core/launcher-contract.mjs";
import { copyProduct, makeAccount, pointAtAccount, runLauncher, stubNode } from "./lib/sandbox.mjs";

const fixture = JSON.parse(readFileSync(new URL("../fixtures/launcher/stamps.json", import.meta.url), "utf8"));
const PATTERN = new RegExp(fixture.pattern);
const CLIENTS = ["claude", "codex", "omp"];

let product;
let account;
let launcher;
before(() => {
  product = copyProduct();
  account = makeAccount(product.root, { record: null });
  launcher = pointAtAccount(product.plugin, account.account);
});
after(() => product.drop());

const say = (...lines) => lines.map((line) => `printf '%s\\n' '${line}'`).join("\n");
const eventOf = (step) => (step.event === "pre" ? "pre" : step.isError === true ? "failure" : "post");

function bodyOf(step) {
  if (step.failure === true) return say("not a protocol line");
  return step.event === "pre" ? say(JSON.stringify(step.answer), END_TOKEN) : say("{}", END_TOKEN);
}

function runStep(client, step) {
  writeFileSync(join(account.state, "node-path"), `${stubNode(product.root, bodyOf(step))}\n`);
  return runLauncher({ launcher, args: ["--client", client, "--event", eventOf(step)], input: "{}" });
}

const stampPath = (name, client) => join(account.state, `${name}.${client}`);
const valueOf = (name, client) => (existsSync(stampPath(name, client)) ? readFileSync(stampPath(name, client), "utf8") : null);

function clearStamps() {
  for (const name of readdirSync(account.state)) if (/^\.?hook-/.test(name)) rmSync(join(account.state, name), { force: true });
}

for (const entry of fixture.cases) {
  for (const client of CLIENTS) {
    test(`stamp fixture ${entry.id} on ${client} through launcher.sh: ${entry.name}`, async () => {
      clearStamps();
      const seen = [];
      const startedAt = Math.floor(Date.now() / 1000);
      for (const step of entry.steps) {
        if (step.pause !== undefined) {
          await sleep(step.pause);
          continue;
        }
        runStep(client, step);
        if (entry.later !== undefined) seen.push(Number(valueOf(entry.later, client)));
      }
      const endedAt = Math.floor(Date.now() / 1000);
      for (const [name, kind] of Object.entries(entry.expect)) {
        const text = valueOf(name, client);
        if (kind === "absent") {
          assert.equal(text, null, `${name} must be absent`);
          continue;
        }
        assert.match(text, PATTERN, `${name} holds one number and a newline`);
        assert.ok(Number(text) >= startedAt && Number(text) <= endedAt, `${name} holds the current time in seconds`);
      }
      if (entry.later !== undefined) assert.ok(seen.length === 2 && seen[1] > seen[0], "the later failure overwrote the first");
      assert.deepEqual(readdirSync(account.state).filter((name) => name.startsWith(".")), [], "no temporary file stays");
    });
  }
}
