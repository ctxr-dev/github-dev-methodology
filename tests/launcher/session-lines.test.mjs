import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { ADAPTERS } from "../../plugins/calmer/skills/calmer/scripts/clients/detect.mjs";
import { runHook } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { sharedAtomicOf } from "../../plugins/calmer/skills/calmer/scripts/clients/probe.mjs";
import { sessionOut } from "../../plugins/calmer/skills/calmer/scripts/clients/session.mjs";
import { hookSwitches } from "../../plugins/calmer/skills/calmer/scripts/clients/switches.mjs";
import { ASSETS_DIR } from "../../plugins/calmer/skills/calmer/scripts/core/config/context.mjs";
import { setKey } from "../../plugins/calmer/skills/calmer/scripts/core/config/layers.mjs";
import { pathDiffersLine } from "../../plugins/calmer/skills/calmer/scripts/core/init/codex-rules.mjs";
import { guideLines } from "../../plugins/calmer/skills/calmer/scripts/core/size/guide.mjs";
import { loadRegistry } from "../../plugins/calmer/skills/calmer/scripts/core/registry/load.mjs";
import { IDENTITY, homeWithMerge } from "./lib/scoped-home.mjs";

const SCRIPT = "/p/scripts/calmer.mjs";
const OLD_SCRIPT = "/old/plugin/scripts/calmer.mjs";

async function setUpHome(t) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "calmer-session-")));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  await homeWithMerge(home, "ask");
  return home;
}

async function sessionLines(home, client, over = {}) {
  const ports = { account: home, home, identity: IDENTITY, now: () => Date.UTC(2026, 11, 1), switches: hookSwitches({ home }), script: SCRIPT, ...over };
  const answer = await runHook({ client, event: "SessionStart", payload: { session_id: "s1", cwd: home }, env: {}, ports });
  const text = client === "omp" ? answer.out.additionalContext : answer.out.hookSpecificOutput.additionalContext;
  return text.split("\n");
}

async function setGuide(home, value) {
  const registry = loadRegistry(join(ASSETS_DIR, "registry"));
  await setKey({ home, scope: "repo", identity: IDENTITY, atomic: sharedAtomicOf(), registry, key: "splitting.guide", value });
}

test("SessionStart carries the two splitting lines by default on every client", async (t) => {
  const home = await setUpHome(t);
  for (const client of ["claude", "codex", "omp"]) {
    const lines = await sessionLines(home, client);
    const guide = guideLines("on");
    assert.deepEqual(lines.filter((line) => guide.includes(line)), [...guide], client);
  }
});

test("SessionStart carries no splitting line when splitting.guide is off", async (t) => {
  const home = await setUpHome(t);
  await setGuide(home, "off");
  const guide = guideLines("on");
  for (const client of ["claude", "codex", "omp"]) assert.deepEqual((await sessionLines(home, client)).filter((line) => guide.includes(line)), [], client);
});

test("a Codex rules file that names another plugin shows one path line on Codex only", async (t) => {
  const home = await setUpHome(t);
  mkdirSync(join(home, ".codex", "rules"), { recursive: true });
  writeFileSync(join(home, ".codex", "rules", "calmer.rules"), `prefix_rule(\n    pattern = ["node", ${JSON.stringify(OLD_SCRIPT)}, "merge"],\n    decision = "prompt",\n)\n`);
  const line = pathDiffersLine(OLD_SCRIPT, SCRIPT);
  assert.deepEqual((await sessionLines(home, "codex")).filter((entry) => entry === line), [line]);
  for (const client of ["claude", "omp"]) assert.deepEqual((await sessionLines(home, client)).filter((entry) => entry === line), [], client);
});

test("a Codex rules file that names the running plugin, or no file at all, adds no path line", async (t) => {
  const home = await setUpHome(t);
  const mentions = async () => (await sessionLines(home, "codex")).filter((entry) => entry.includes("Codex rules file"));
  assert.deepEqual(await mentions(), []);
  mkdirSync(join(home, ".codex", "rules"), { recursive: true });
  writeFileSync(join(home, ".codex", "rules", "calmer.rules"), `prefix_rule(\n    pattern = ["node", ${JSON.stringify(SCRIPT)}, "merge"],\n    decision = "prompt",\n)\n`);
  assert.deepEqual(await mentions(), []);
});

const JSON_SHAPE = Object.freeze({ output: "json", event: "Greeting", field: "context" });
const EXTENSION_SHAPE = Object.freeze({ output: "extension", event: "greeting", field: "banner" });

async function shapedOut(home, client, sessionStartShape) {
  const ports = { account: home, home, identity: IDENTITY, now: () => Date.UTC(2026, 11, 1), switches: hookSwitches({ home }), script: SCRIPT, readFile: readFileSync };
  const adapter = { ...ADAPTERS[client], sessionStartShape };
  return sessionOut({ client, adapter, payload: { session_id: "s1", cwd: home }, env: {}, ports });
}

test("the SessionStart payload takes its form and its field names from the shape of the adapter and not from the client name", async (t) => {
  const home = await setUpHome(t);
  for (const client of ["claude", "codex", "omp"]) {
    const own = await shapedOut(home, client, ADAPTERS[client].sessionStartShape);
    const text = (own.hookSpecificOutput ?? own).additionalContext;
    assert.ok(text.length > 0, client);
    assert.deepEqual(await shapedOut(home, client, JSON_SHAPE), { hookSpecificOutput: { hookEventName: "Greeting", context: text } }, client);
    assert.deepEqual(await shapedOut(home, client, EXTENSION_SHAPE), { banner: text }, client);
  }
});

test("the shapes of the three adapters write the answers that the clients read", async (t) => {
  const home = await setUpHome(t);
  for (const client of ["claude", "codex"]) assert.deepEqual(Object.keys((await shapedOut(home, client, ADAPTERS[client].sessionStartShape)).hookSpecificOutput), ["hookEventName", "additionalContext"], client);
  assert.deepEqual(Object.keys(await shapedOut(home, "omp", ADAPTERS.omp.sessionStartShape)), ["additionalContext"]);
});

test("a SessionStart shape that Calmer cannot write is refused and never guessed", async (t) => {
  const home = await setUpHome(t);
  const unusable = [
    null,
    undefined,
    "json",
    [],
    {},
    { output: "smoke", event: "SessionStart", field: "additionalContext" },
    { output: "toString", event: "SessionStart", field: "additionalContext" },
    { output: "json", event: "SessionStart" },
    { output: "json", event: "SessionStart", field: "" },
    { output: "json", field: "additionalContext" },
    { output: "extension", event: "session_start" },
    { output: "extension", field: "additionalContext" },
    { output: "extension", event: "session_start", field: 7 },
  ];
  for (const shape of unusable) await assert.rejects(shapedOut(home, "claude", shape), /no usable SessionStart shape/, JSON.stringify(shape));
});

test("a home that is not set up answers with an empty object in the shape of every client", async (t) => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "calmer-session-")));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  for (const client of ["claude", "codex", "omp"]) assert.deepEqual(await shapedOut(home, client, ADAPTERS[client].sessionStartShape), {}, client);
  assert.deepEqual(await shapedOut(home, "claude", JSON_SHAPE), {});
});
