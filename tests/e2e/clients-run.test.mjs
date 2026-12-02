import assert from "node:assert/strict";
import { test } from "node:test";
import { quotedSentences } from "../authority/lib/copy-kit.mjs";
import { EXIT as GATE_EXIT, GateError } from "../tools/gate/errors.mjs";
import { EXIT, SECTION, main, parseArgs, typedCommand } from "../../e2e/clients/run.mjs";

const ITEM_71 = quotedSentences(71);
const itemLine = (command) => `${ITEM_71.replace("<command>", command)}\n`;
const CLIENTS = ["claude", "codex", "omp"];
const passed = (client) => ({ client, version: "9.9.9", checks: [{ name: "the deny reached the model", ok: true }, { name: "the probe did not run", ok: true }] });

function session(deps = {}) {
  const written = { out: "", err: "" };
  const calls = { prove: [], write: [], guard: 0 };
  const wired = {
    ps: "/bin/ps",
    ancestor: () => null,
    env: {},
    out: (text) => (written.out += text),
    err: (text) => (written.err += text),
    prove: async ({ client }) => {
      calls.prove.push(client);
      return passed(client);
    },
    record: {
      guard: () => {
        calls.guard += 1;
      },
      write: (section, entries) => {
        calls.write.push({ section, entries });
        return { path: "/state/evidence/tree.json" };
      },
    },
    ...deps,
  };
  return { written, calls, run: (argv) => main(argv, wired) };
}

test("the refusal exit is the gate's not-ready code, 3", () => {
  assert.equal(EXIT.notRun, 3);
  assert.equal(EXIT.notRun, GATE_EXIT.notReady);
});

test("a client among the ancestors is refused with the line of copy item 71 and the typed command, and nothing starts or is written", async () => {
  const { written, calls, run } = session({ ancestor: () => "claude", env: { npm_lifecycle_event: "e2e:clients" } });
  assert.equal(await run([]), EXIT.notRun);
  assert.equal(written.err, itemLine("npm run e2e:clients"));
  assert.equal(written.out, "");
  assert.deepEqual(calls, { prove: [], write: [], guard: 0 });
});

test("every client binary is refused, whatever name the ancestor check reports", async () => {
  for (const client of CLIENTS) {
    const { written, calls, run } = session({ ancestor: () => client });
    assert.equal(await run([]), EXIT.notRun, client);
    assert.equal(written.err, itemLine("node e2e/clients/run.mjs"), client);
    assert.deepEqual(calls.prove, [], client);
    assert.deepEqual(calls.write, [], client);
  }
});

test("a typed command is repeated whole, by npm and by node", async () => {
  assert.equal(typedCommand([], { npm_lifecycle_event: "e2e:clients" }), "npm run e2e:clients");
  assert.equal(typedCommand(["--clients", "omp"], { npm_lifecycle_event: "e2e:clients" }), "npm run e2e:clients -- --clients omp");
  assert.equal(typedCommand([], {}), "node e2e/clients/run.mjs");
  assert.equal(typedCommand(["--clients", "omp"], { npm_lifecycle_event: "evals" }), "node e2e/clients/run.mjs --clients omp");
  const { written, run } = session({ ancestor: () => "codex", env: { npm_lifecycle_event: "e2e:clients" } });
  await run(["--clients", "codex"]);
  assert.equal(written.err, itemLine("npm run e2e:clients -- --clients codex"));
});

test("an ancestry that cannot be read is refused the same way and says so", async () => {
  const { written, calls, run } = session({ ps: null });
  assert.equal(await run([]), EXIT.notRun);
  assert.ok(written.err.startsWith(itemLine("node e2e/clients/run.mjs")));
  assert.match(written.err, /could not be read/);
  assert.deepEqual(calls, { prove: [], write: [], guard: 0 });
  const unknown = session({ ancestor: () => "unknown" });
  assert.equal(await unknown.run([]), EXIT.notRun);
  assert.deepEqual(unknown.calls.prove, []);
});

test("the arguments name the clients and refuse anything else", () => {
  assert.deepEqual(parseArgs([]), { clients: CLIENTS });
  assert.deepEqual(parseArgs(["--clients", "omp,claude,omp"]), { clients: ["omp", "claude"] });
  for (const bad of [["--clients"], ["--clients", "cursor"], ["--clients", ""], ["--bogus", "1"], ["claude"], ["--clients", "claude", "--clients"]]) assert.equal(parseArgs(bad), null, bad.join(" "));
});

test("a usage error exits 64 and names the usage, before any refusal", async () => {
  const { written, calls, run } = session({ ancestor: () => "claude" });
  assert.equal(await run(["--bogus", "1"]), EXIT.usage);
  assert.equal(EXIT.usage, 64);
  assert.match(written.err, /^usage: node e2e\/clients\/run\.mjs \[--clients /);
  assert.deepEqual(calls, { prove: [], write: [], guard: 0 });
});

test("with no client above it the run goes on, proves each client once in order and writes one section", async () => {
  const { written, calls, run } = session();
  assert.equal(await run([]), EXIT.ok);
  assert.deepEqual(calls.prove, CLIENTS);
  assert.equal(calls.guard, 1);
  assert.equal(calls.write.length, 1);
  assert.equal(calls.write[0].section, SECTION);
  assert.equal(SECTION, "e2e-clients");
  assert.deepEqual(calls.write[0].entries, CLIENTS.map((name) => ({ name, total: 2, failed: 0, skipped: 0 })));
  assert.match(written.out, /^claude \(9\.9\.9\): passed\n {2}ok: the deny reached the model\n/);
  assert.match(written.out, /record: \/state\/evidence\/tree\.json\n$/);
  assert.equal(written.err, "");
});

test("--clients runs only the named clients", async () => {
  const { calls, run } = session();
  assert.equal(await run(["--clients", "omp,claude"]), EXIT.ok);
  assert.deepEqual(calls.prove, ["omp", "claude"]);
  assert.deepEqual(calls.write[0].entries.map((entry) => entry.name), ["omp", "claude"]);
});

test("a client whose hook cannot be proven fails the run, the others still run, and the failure is in the section", async () => {
  const prove = async ({ client }) => (client === "codex"
    ? { client, version: "0.134.0", checks: [{ name: "the deny reached the model", ok: false, detail: "no request carried the reason" }, { name: "the probe did not run", ok: true }] }
    : passed(client));
  const { written, calls, run } = session({ prove });
  assert.equal(await run([]), EXIT.failed);
  assert.equal(EXIT.failed, 1);
  assert.deepEqual(calls.write[0].entries.find((entry) => entry.name === "codex"), { name: "codex", total: 2, failed: 1, skipped: 0 });
  assert.match(written.out, /codex \(0\.134\.0\): failed\n {2}FAIL: the deny reached the model: no request carried the reason\n {2}ok: the probe did not run\n/);
  assert.match(written.out, /^claude \(9\.9\.9\): passed/);
  assert.match(written.out, /omp \(9\.9\.9\): passed/);
});

test("a client that cannot be started is not green: it is recorded as not run and the exit is 3", async () => {
  const prove = async ({ client }) => (client === "omp" ? { client, blocker: "omp is not installed: it is not on the PATH" } : passed(client));
  const { written, calls, run } = session({ prove });
  assert.equal(await run([]), EXIT.notRun);
  assert.deepEqual(calls.write[0].entries.find((entry) => entry.name === "omp"), { name: "omp", notRun: "omp is not installed: it is not on the PATH" });
  assert.match(written.err, /skipped omp: omp is not installed: it is not on the PATH\. A skipped client is never green\.\n/);
});

test("a failed hook proof outranks a client that did not run", async () => {
  const prove = async ({ client }) => (client === "omp" ? { client, blocker: "omp is not installed" } : { client, version: "1", checks: [{ name: "x", ok: client !== "claude" }] });
  const { run } = session({ prove });
  assert.equal(await run([]), EXIT.failed);
});

test("a proof that throws is a failed proof, never a crash and never a pass", async () => {
  const prove = async ({ client }) => {
    if (client === "claude") throw new Error("spawn claude ENOENT");
    return passed(client);
  };
  const { written, calls, run } = session({ prove });
  assert.equal(await run([]), EXIT.failed);
  assert.deepEqual(calls.write[0].entries[0], { name: "claude", total: 1, failed: 1, skipped: 0 });
  assert.match(written.out, /claude: failed\n {2}FAIL: the proof ran: spawn claude ENOENT\n/);
});

test("a client with no check at all is recorded with total 0, which the gate never accepts", async () => {
  const { calls, run } = session({ prove: async ({ client }) => ({ client, version: "1", checks: [] }) });
  assert.equal(await run(["--clients", "claude"]), EXIT.ok);
  assert.deepEqual(calls.write[0].entries, [{ name: "claude", total: 0, failed: 0, skipped: 0 }]);
});

test("a record that cannot be written stops the run before any client starts", async () => {
  const record = {
    guard: () => {
      throw new GateError("the working tree is not clean outside evidence/release.json (1): commit or remove these first");
    },
    write: () => assert.fail("nothing is written"),
  };
  const { written, calls, run } = session({ record });
  assert.equal(await run([]), EXIT.notRun);
  assert.deepEqual(calls.prove, []);
  assert.match(written.err, /the working tree is not clean/);
});

test("a guard that fails for another reason is not hidden", async () => {
  const record = {
    guard: () => {
      throw new TypeError("a bug");
    },
    write: () => assert.fail("nothing is written"),
  };
  const { run } = session({ record });
  await assert.rejects(() => run([]), TypeError);
});
