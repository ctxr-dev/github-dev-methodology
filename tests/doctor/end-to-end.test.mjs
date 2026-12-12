import assert from "node:assert/strict";
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, test } from "node:test";
import { main } from "../../plugins/calmer/skills/calmer/scripts/calmer.mjs";
import { CHECKS_DIR, discoverNames } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/discover.mjs";
import { createExec } from "../../plugins/calmer/skills/calmer/scripts/core/exec.mjs";
import { checkEnvelope, createOutput, resetMasker } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { seededMasker } from "../seams/lib/masker.mjs";
import { tmpDir } from "../seams/lib/tmp.mjs";
import { shellSyntax } from "./lib/shell.mjs";
import { NOW, claude, codex, omp } from "./lib/world.mjs";

afterEach(() => resetMasker());

function machine(t, extra = {}) {
  const account = tmpDir(t, "doctor-e2e-");
  const home = join(account, ".calmer");
  mkdirSync(join(home, "state"), { recursive: true });
  writeFileSync(join(home, "config.json"), '{"v":2,"scope":"global","set":{}}\n');
  writeFileSync(join(account, ".calmer.configured"), `${home}\n`);
  return { account, home, ctx: { account, cwd: account, env: { PATH: "/usr/bin:/bin" }, clients: new Map([["claude", claude], ["codex", codex], ["omp", omp]]), isTerminal: false, ancestor: null, now: NOW, ...extra } };
}

function withLocalSyntax(context) {
  const exec = context.exec ?? createExec({ home: null, env: context.env });
  return { ...context, exec: { ...exec, shellSyntax } };
}

async function run(args, ctx) {
  const out = [];
  const err = [];
  const output = createOutput({ out: (text) => out.push(text), err: (text) => err.push(text), masker: seededMasker() });
  const exit = await main(["doctor", ...args], { output, loadMasker: async () => seededMasker(), makeContext: (base) => withLocalSyntax({ ...base, ...ctx }) });
  return { exit, out, err, text: out.join("") };
}

test("every file of the checks folder is served by its own doctorChecks", async () => {
  const names = discoverNames();
  assert.ok(names.includes("doctor"));
  const unserved = [];
  for (const name of names) {
    const loaded = await import(`${CHECKS_DIR}/${name}.mjs`);
    if (typeof loaded.doctorChecks !== "function") unserved.push(name);
  }
  assert.deepEqual(unserved, []);
});

test("a healthy set up machine prints plain lines, a table only for yellow rows, and exits 0", async (t) => {
  const { ctx } = machine(t);
  const { exit, text } = await run([], ctx);
  assert.equal(exit, 0, text);
  assert.match(text, /^Clients: Claude, Codex and OMP are inside the range that Calmer tested$/m);
  assert.match(text, /^Hooks: the launcher is fine; the live hook is not checked from a plain terminal$/m);
  assert.match(text, /^Limits: \d+ things that no hook closes; calmer doctor --all lists them$/m);
  assert.doesNotMatch(text, /could not run|exports no doctorChecks/);
  const table = text.split("\n").filter((line) => line.startsWith("| "));
  assert.ok(table.every((line) => !line.startsWith("| red ")), text);
  assert.ok(table.slice(2).every((line) => /^\| yellow \| [^|]+ \| .+ \|$/.test(line)), text);
});

test("doctor --json is one valid envelope whose checks keep the three levels", async (t) => {
  const { ctx } = machine(t);
  const { exit, out } = await run(["--json"], ctx);
  assert.equal(out.length, 1);
  const envelope = JSON.parse(out[0]);
  assert.deepEqual(checkEnvelope(envelope), []);
  assert.equal(envelope.ok, exit === 0);
  assert.ok(envelope.data.checks.length > 10);
  for (const entry of envelope.data.checks) {
    assert.ok(["ok", "warn", "fail"].includes(entry.level), JSON.stringify(entry));
    assert.ok(entry.id !== "" && entry.message !== "");
  }
  assert.deepEqual(envelope.warnings.map((entry) => entry.id), envelope.data.checks.filter((entry) => entry.level === "warn").map((entry) => entry.id));
});

test("doctor --all lists the details of every line, and no line is hidden by a plain run", async (t) => {
  const { ctx } = machine(t);
  const plain = await run([], ctx);
  const all = await run(["--all"], ctx);
  assert.ok(all.text.split("\n").length > plain.text.split("\n").length);
  assert.match(all.text, /^  On OMP, an `eval` cell runs shell commands that no `tool_call` event shows/m);
  assert.match(all.text, /^  Claude: version not known here/m);
  assert.doesNotMatch(plain.text, /`eval` cell/);
});

test("a broken launcher turns the run red, fills the errors and exits 1", async (t) => {
  const plugin = tmpDir(t, "doctor-broken-");
  mkdirSync(join(plugin, "clients"), { recursive: true });
  writeFileSync(join(plugin, "calmer.mjs"), "");
  const { ctx } = machine(t, { scriptPath: join(plugin, "calmer.mjs") });
  const { exit, text, out } = await run(["--json"], ctx);
  assert.equal(exit, 1);
  const envelope = JSON.parse(out[0]);
  assert.equal(envelope.ok, false);
  assert.ok(envelope.errors.some((entry) => entry.id === "hooks.launcher" && /launcher is missing/.test(entry.message)), text);
});

test("an argument that doctor does not know exits 2 with the usage line and runs no check", async (t) => {
  const { ctx } = machine(t);
  for (const args of [["--fix"], ["--online"], ["x"]]) {
    const { exit, err, out } = await run(args, ctx);
    assert.equal(exit, 2, args.join(" "));
    assert.match(err.join("") + out.join(""), /usage: calmer doctor \[--all\] \[--accept-rules\] \[--json\]/);
  }
});

test("a machine that was never set up reads yellow and not red", async (t) => {
  const account = tmpDir(t, "doctor-fresh-");
  const { exit, text } = await run([], { account, cwd: account, env: { PATH: "/usr/bin:/bin" }, clients: new Map([["claude", claude]]), isTerminal: false, ancestor: null, now: NOW });
  assert.equal(exit, 0, text);
  assert.match(text, /Calmer is not set up on this machine yet/);
  assert.match(text, /^Hooks: not configured/m);
  assert.equal(readdirSync(account).includes(".calmer.configured"), false);
});

test("the two checks files that were the first to move are not red", async (t) => {
  const { ctx } = machine(t);
  const { exit, out } = await run(["--json"], ctx);
  assert.equal(exit, 0, out.join(""));
  const checks = JSON.parse(out.join("")).data.checks;
  for (const id of ["skill-surfaces", "size-rule"]) {
    const found = checks.filter((entry) => entry.id === id);
    assert.ok(found.length > 0, `${id} is missing`);
    assert.ok(found.every((entry) => entry.level !== "fail"), JSON.stringify(found));
  }
});

const OFF_HERE = "GitHub features are off here: this project is on git.example.com";

test("a project on a host without GitHub prints the off-here sentence as a plain line and adds no table row", async (t) => {
  const { ctx } = machine(t, { providerOff: OFF_HERE });
  const { exit, text } = await run([], ctx);
  assert.equal(exit, 0, text);
  assert.ok(text.split("\n").includes(OFF_HERE), text);
  assert.ok(!text.split("\n").some((line) => line.startsWith("| ") && line.includes("git.example.com")), text);
});

test("a project with GitHub features on prints no off-here sentence and lists no provider check", async (t) => {
  const { ctx } = machine(t, { providerOff: null });
  const { text, out } = await run(["--json"], ctx);
  assert.doesNotMatch(text, /GitHub features are off here/);
  assert.equal(JSON.parse(out.join("")).data.checks.some((entry) => entry.id === "provider"), false);
});

test("doctor --json lists the provider check when GitHub features are off", async (t) => {
  const { ctx } = machine(t, { providerOff: OFF_HERE });
  const { out } = await run(["--json"], ctx);
  const found = JSON.parse(out.join("")).data.checks.filter((entry) => entry.id === "provider");
  assert.deepEqual(found, [{ id: "provider", level: "ok", message: OFF_HERE }]);
});
