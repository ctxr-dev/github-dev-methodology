import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { EventEmitter } from "node:events";
import { closeSync, existsSync, openSync, writeFileSync } from "node:fs";
import { devNull } from "node:os";
import { join } from "node:path";
import { afterEach, test } from "node:test";
import { COMMANDS_DIR, findCommand, installCrashHandlers, listCommands, main, parseArgv } from "../../plugins/calmer/skills/calmer/scripts/calmer.mjs";
import { WITHHELD, checkEnvelope, createOutput, resetMasker } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { MASKED, SEED, seededMasker } from "./lib/masker.mjs";
import { REPO_ROOT, SCRIPTS_DIR, tmpDir } from "./lib/tmp.mjs";

const DEMO = join(REPO_ROOT, "tests/fixtures/contracts/demo-commands");
afterEach(() => resetMasker());

function capture(masker) {
  const out = [];
  const err = [];
  return { out, err, output: createOutput({ out: (text) => out.push(text), err: (text) => err.push(text), masker }) };
}

const command = (description, body) => `export const meta = { description: ${JSON.stringify(description)}, usage: "calmer x" };\nexport async function run(args, ctx) {\n${body}\n}\n`;

function commandsIn(t, files) {
  const dir = tmpDir(t, "cmds-");
  for (const [name, source] of Object.entries(files)) writeFileSync(join(dir, name), source);
  return dir;
}

test("global flags are taken out and the leading words name the command", () => {
  assert.deepEqual(parseArgv(["pr", "watch", "--json", "o/r#7"]), { flags: { json: true, help: false, fast: false }, args: ["pr", "watch", "o/r#7"], words: ["pr", "watch"] });
  assert.deepEqual(parseArgv(["work", "ABC-1"]).words, ["work"]);
  assert.deepEqual(parseArgv(["-h"]).flags.help, true);
  assert.deepEqual(parseArgv(["a", "b", "c", "d"]).words, ["a", "b", "c"]);
  assert.deepEqual(parseArgv(["../x", "y"]).words, []);
});

test("a command is found by file name and the longest name wins", (t) => {
  const dir = commandsIn(t, { "pr.mjs": command("pr", "return 0;"), "pr-watch.mjs": command("watch", "return 0;") });
  assert.deepEqual(findCommand(dir, ["pr", "watch"]), { name: "pr-watch", file: join(dir, "pr-watch.mjs"), used: 2 });
  assert.equal(findCommand(dir, ["pr"]).name, "pr");
  assert.equal(findCommand(dir, ["nothing"]), null);
});

test("a new command needs no registry edit", async (t) => {
  const dir = commandsIn(t, {});
  const io = capture(seededMasker());
  assert.equal(await main(["fresh"], { commandsDir: dir, output: io.output, loadMasker: async () => seededMasker() }), 2);
  writeFileSync(join(dir, "fresh.mjs"), command("a new one", "return { lines: [`ran with ${args.join(',')}`] };"));
  assert.equal(await main(["fresh", "a", "b"], { commandsDir: dir, output: io.output, loadMasker: async () => seededMasker() }), 0);
  assert.deepEqual(io.out, ["ran with a,b\n"]);
  assert.match(io.err.join(""), /unknown command "fresh"/);
});

test("--json prints one envelope for a success and for a failure", async () => {
  const io = capture();
  const loadMasker = async () => seededMasker();
  assert.equal(await main(["demo", "--json"], { commandsDir: DEMO, output: io.output, loadMasker }), 0);
  assert.equal(await main(["broken", "--json"], { commandsDir: DEMO, output: io.output, loadMasker }), 4);
  assert.equal(io.out.length, 2);
  const [ok, failed] = io.out.map((line) => JSON.parse(line));
  assert.deepEqual(checkEnvelope(ok), []);
  assert.deepEqual(checkEnvelope(failed), []);
  assert.deepEqual([ok.ok, failed.ok, failed.errors.length], [true, false, 1]);
});

test("help lists the commands from their meta and a bare call is a usage error", async () => {
  const io = capture();
  const loadMasker = async () => seededMasker();
  assert.equal(await main(["--help"], { commandsDir: DEMO, output: io.output, loadMasker }), 0);
  assert.equal(await main([], { commandsDir: DEMO, output: io.output, loadMasker }), 2);
  assert.equal(await main(["demo", "--help"], { commandsDir: DEMO, output: io.output, loadMasker }), 0);
  const text = io.out.join("");
  assert.match(text, /broken: fixture command that needs the user/);
  assert.match(text, /usage: calmer demo/);
  assert.deepEqual((await listCommands(DEMO)).map((row) => row.name), ["broken", "demo"]);
});

test("a command that throws a token prints the masked form and exit 1", async (t) => {
  const dir = commandsIn(t, { "boom.mjs": command("boom", `throw new Error("leak ${SEED}");`) });
  const io = capture();
  assert.equal(await main(["boom"], { commandsDir: dir, output: io.output, loadMasker: async () => seededMasker() }), 1);
  const printed = io.err.join("");
  assert.equal(printed.includes(SEED), false);
  assert.match(printed, new RegExp(`leak ${MASKED.replaceAll("*", "\\*").replaceAll("(", "\\(").replaceAll(")", "\\)").replaceAll(".", "\\.")}`));
});

test("a command file without meta and run is refused", async (t) => {
  const dir = commandsIn(t, { "odd.mjs": "export const nothing = 1;\n" });
  const io = capture();
  assert.equal(await main(["odd"], { commandsDir: dir, output: io.output, loadMasker: async () => seededMasker() }), 1);
  assert.match(io.err.join(""), /must export meta\.description and run/);
});

test("the crash handlers print through the masker for an uncaught error and a rejection", async () => {
  for (const event of ["uncaughtException", "unhandledRejection"]) {
    const proc = new EventEmitter();
    const exited = new Promise((resolve) => (proc.exit = resolve));
    const io = capture(seededMasker());
    const remove = installCrashHandlers({ proc, output: io.output });
    proc.emit(event, new Error(`crash ${SEED}`));
    assert.equal(await exited, 1);
    assert.equal(io.err.join("").includes(SEED), false, event);
    assert.match(io.err.join(""), /calmer: unexpected error/);
    remove();
    assert.equal(proc.listenerCount(event), 0);
  }
});

test("with no masker a crash prints only the fixed text", async () => {
  const proc = new EventEmitter();
  const exited = new Promise((resolve) => (proc.exit = resolve));
  const io = capture();
  installCrashHandlers({ proc, output: io.output });
  proc.emit("uncaughtException", new Error(SEED));
  await exited;
  assert.deepEqual(io.err, [`${WITHHELD}\n`]);
});

test("a crash handler that cannot print its report still ends the process", async () => {
  const proc = new EventEmitter();
  const exits = [];
  proc.exit = (code) => exits.push(code);
  installCrashHandlers({ proc, output: capture(seededMasker()).output });
  for (const event of ["uncaughtException", "unhandledRejection"]) {
    const [report] = proc.listeners(event);
    await report(Object.create(null));
  }
  assert.deepEqual(exits, [1, 1]);
});

test("the real entry point with no writable terminal exits with 1 and does not loop on its own errors", () => {
  const unwritable = openSync(devNull, "r");
  const detector = new URL("./lib/rejection-storm.preload.mjs", import.meta.url).href;
  const run = spawnSync(process.execPath, ["--import", detector, join(SCRIPTS_DIR, "calmer.mjs"), "--help"], { stdio: ["ignore", unwritable, unwritable], timeout: 120_000 });
  closeSync(unwritable);
  assert.equal(run.status, 1, `exit ${run.status}, signal ${run.signal}`);
});

test("the real entry point sets umask 077 before it does anything else", () => {
  const probe = new URL("./lib/umask-probe.preload.mjs", import.meta.url).href;
  const run = spawnSync(process.execPath, ["--import", probe, join(SCRIPTS_DIR, "calmer.mjs"), "--help"], { encoding: "utf8", timeout: 120_000 });
  assert.match(run.stderr, /umask=0077\n$/);
});

test("the real entry point refuses to print without a masker and lists commands with one", () => {
  const entry = join(SCRIPTS_DIR, "calmer.mjs");
  const run = (...args) => spawnSync(process.execPath, [entry, ...args], { encoding: "utf8" });
  const maskerLanded = existsSync(join(SCRIPTS_DIR, "core/secrets/index.mjs"));
  const help = run("--help");
  if (maskerLanded) {
    assert.equal(help.status, 0);
    assert.match(help.stdout, /validate release/);
  } else {
    assert.equal(help.status, 1);
    assert.equal(help.stdout, "");
    assert.match(help.stderr, /details withheld: the masker is not available/);
  }
  assert.equal(run("no-such-command").status, maskerLanded ? 2 : 1);
  assert.ok(COMMANDS_DIR.endsWith("scripts/commands"));
});

test("a command file that only has the retired meta.summary is refused", async (t) => {
  const dir = commandsIn(t, { "old.mjs": 'export const meta = { summary: "old words" };\nexport async function run() { return 0; }\n' });
  const io = capture();
  assert.equal(await main(["old"], { commandsDir: dir, output: io.output, loadMasker: async () => seededMasker() }), 1);
  assert.match(io.err.join(""), /must export meta\.description and run/);
});

test("a hyphenated command word is one word and reaches the command file", () => {
  assert.deepEqual(parseArgv(["pr", "request-reviews", "7", "--dry-run"]).words, ["pr", "request-reviews"]);
  assert.deepEqual(parseArgv(["work", "ABC-1"]).words, ["work"]);
  assert.deepEqual(parseArgv(["pr", "-x", "y"]).words, ["pr"]);
  assert.deepEqual(parseArgv(["a--b", "c-", "-d"]).words, []);
  assert.deepEqual(findCommand(COMMANDS_DIR, ["pr", "request-reviews"]), { name: "pr-request-reviews", file: join(COMMANDS_DIR, "pr-request-reviews.mjs"), used: 2 });
  assert.equal(findCommand(COMMANDS_DIR, ["pr", "request", "reviews"]).used, 3);
});

test("the documented spelling pr request-reviews runs through the real dispatcher and help lists it the same way", async () => {
  const io = capture();
  const loadMasker = async () => seededMasker();
  assert.equal(await main(["pr", "request-reviews", "--help"], { commandsDir: COMMANDS_DIR, output: io.output, loadMasker }), 0);
  assert.match(io.out.join(""), /^pr request-reviews: /);
  assert.deepEqual(io.err, []);
  const names = (await listCommands(COMMANDS_DIR)).map((row) => row.name);
  assert.ok(names.includes("pr request-reviews"), names.join(", "));
  assert.ok(!names.includes("pr request reviews"));
});
