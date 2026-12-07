import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { test } from "node:test";
import { EXIT, PREFLIGHT, SECTION, main } from "../../e2e/live/run.mjs";
import { ABORT_EXIT, FOREIGN_READ, SANDBOX_REPO } from "../../tests/helpers/live-guard.mjs";
import { GateError } from "../../tests/tools/gate/errors.mjs";

function repoWithOrigin(t) {
  const dir = mkdtempSync(join(tmpdir(), "e2e-live-origin-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  assert.equal(spawnSync("git", ["init", "-q", dir]).status, 0);
  assert.equal(spawnSync("git", ["-C", dir, "remote", "add", "origin", `https://github.com/${SANDBOX_REPO}.git`]).status, 0);
  return dir;
}

const SANDBOX_READ = `repos/${SANDBOX_REPO}`;
const ok = (stdout = "") => ({ status: 0, stdout, stderr: "" });
const answerOf = (args, { control = ABORT_EXIT, sandbox = ok("{}") } = {}) => {
  if (args[1] === FOREIGN_READ[1]) return { status: control, stdout: "", stderr: "live-guard: abort" };
  return args[1] === SANDBOX_READ ? sandbox : ok();
};

function rig(changes = {}) {
  const calls = [];
  const out = [];
  const err = [];
  const decisions = changes.decisions ?? (() => []);
  const deps = {
    env: { PATH: "/bin", GH_CONFIG_DIR: "/agent-settings" },
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    record: {
      guard: () => calls.push("guard"),
      write: (section, entries) => {
        calls.push(["write", section, entries]);
        return { path: "/state/record.json" };
      },
    },
    tokenProblems: () => {
      calls.push("tokens");
      return [];
    },
    defaultLoginNotice: () => null,
    openShim: () => {
      calls.push("shim");
      return {
        runGh: (args) => {
          calls.push(["gh", ...args]);
          return answerOf(args, changes);
        },
        decisions,
        close: () => calls.push("close"),
      };
    },
    scenarios: [],
    preflight: () => ({ checks: [{ name: "the sandbox is as the merge steps need it", ok: true }] }),
    ...changes.deps,
  };
  return { deps, calls, out: () => out.join(""), err: () => err.join("") };
}

const scenario = (name, checks) => ({ name, run: async () => ({ checks }) });
const passing = (name) => scenario(name, [{ name: "it held", ok: true }]);
const written = (calls) => calls.filter((call) => Array.isArray(call) && call[0] === "write");

test("an argument is a usage error and nothing runs", async () => {
  const world = rig();
  assert.equal(await main(["--now"], world.deps), EXIT.usage);
  assert.deepEqual(world.calls, []);
  assert.match(world.err(), /^usage: /);
});

test("the exit codes are the gate's: failed 1, not run 3, usage 64", () => {
  assert.deepEqual({ ...EXIT }, { ok: 0, failed: 1, notRun: 3, usage: 64 });
  assert.equal(SECTION, "e2e-live");
});

test("a record that cannot be written stops the run with exit 3 before any token read", async () => {
  const world = rig({ deps: { record: { guard: () => { throw new GateError("the work tree has uncommitted changes", 3); }, write: () => assert.fail("no section") } } });
  assert.equal(await main([], world.deps), EXIT.notRun);
  assert.deepEqual(world.calls, []);
  assert.match(world.err(), /uncommitted changes/);
});

test("a guard failure that is not a gate error is not hidden", async () => {
  const world = rig({ deps: { record: { guard: () => { throw new TypeError("a bug"); }, write: () => {} } } });
  await assert.rejects(main([], world.deps), /a bug/);
});

test("a token read that fails stops the run with exit 3 before any call to the sandbox, and says why", async () => {
  const problem = "the agent's gh has no login for github.com. Owner step: give the agent's gh its own settings folder";
  const world = rig({ deps: { tokenProblems: () => [problem] } });
  assert.equal(await main([], world.deps), EXIT.notRun);
  assert.deepEqual(world.calls, ["guard"]);
  assert.match(world.err(), /no login for github\.com/);
  assert.match(world.err(), /no call reached the sandbox repository/);
  assert.equal(world.out(), "");
});

test("every failed token read is printed, not only the first", async () => {
  const world = rig({ deps: { tokenProblems: () => ["first problem", "second problem"] } });
  assert.equal(await main([], world.deps), EXIT.notRun);
  assert.match(world.err(), /first problem/);
  assert.match(world.err(), /second problem/);
});

const classicAgent = (seen) => (args, { env }) => {
  seen.push({ args, agent: env.GH_CONFIG_DIR !== undefined });
  if (args[0] === "auth") return ok(env.GH_CONFIG_DIR === undefined ? "gho_adminlogin\n" : "ghp_classicagent\n");
  return { status: 0, stdout: "HTTP/2.0 403 Forbidden\n", stderr: "" };
};

test("a default settings folder that holds an admin login is one warning that states the limit, and the run goes on", async (t) => {
  const seen = [];
  const tokenGh = (args, { env }) => {
    seen.push({ args, agent: env.GH_CONFIG_DIR !== undefined });
    if (args[0] === "auth") return ok(env.GH_CONFIG_DIR === undefined ? "gho_adminlogin\n" : "github_pat_agent\n");
    return { status: 0, stdout: "HTTP/2.0 403 Forbidden\n", stderr: "" };
  };
  const world = rig({ deps: { tokenProblems: undefined, defaultLoginNotice: undefined, tokenGh, cwd: repoWithOrigin(t), scenarios: [passing("pr loop")] } });
  assert.equal(await main([], world.deps), EXIT.ok);
  assert.ok(world.calls.includes("shim"), "the run went on to the guarded session");
  const warnings = world.err().trimEnd().split("\n");
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /^warning: gh without GH_CONFIG_DIR \(the default settings folder and the keychain\) holds a login token, not a fine-grained one\. Stated limit, not a refusal: /);
  assert.equal(world.err().includes("gho_adminlogin"), false);
  const reads = seen.filter((read) => read.args[0] === "auth");
  assert.deepEqual(reads.map((read) => read.agent), [true, false], "the first read uses the agent's settings folder, the second does not");
});

test("a classic token in the agent's settings folder stops the run with exit 3 before any call, and the default login warning shows after it", async (t) => {
  const seen = [];
  const world = rig({ deps: { tokenProblems: undefined, defaultLoginNotice: undefined, tokenGh: classicAgent(seen), cwd: repoWithOrigin(t) } });
  assert.equal(await main([], world.deps), EXIT.notRun);
  assert.ok(!world.calls.includes("shim"), "no guard shim was opened");
  assert.equal(world.calls.filter((call) => Array.isArray(call)).length, 0, "no call reached the sandbox");
  const lines = world.err().trimEnd().split("\n");
  assert.match(lines[0], /^the agent's gh holds a classic token/);
  assert.match(lines[1], /^warning: gh without GH_CONFIG_DIR .* holds a login token/);
  assert.match(lines[2], /no call reached the sandbox repository/);
});

test("a control read that the guard does not stop ends the run with exit 3, writes no section and closes the guard", async () => {
  const world = rig({ control: 0 });
  assert.equal(await main([], world.deps), EXIT.notRun);
  assert.match(world.err(), /was not aborted by the guard \(exit 0\)/);
  assert.equal(written(world.calls).length, 0);
  assert.ok(world.calls.includes("close"));
  assert.ok(!world.calls.some((call) => Array.isArray(call) && call[1] === SANDBOX_READ));
});

test("a sandbox repository that cannot be read ends the run with exit 3 and names it", async () => {
  const world = rig({ sandbox: { status: 1, stdout: "", stderr: "gh: Not Found (HTTP 404)\n" } });
  assert.equal(await main([], world.deps), EXIT.notRun);
  assert.match(world.err(), new RegExp(`${SANDBOX_REPO}.*could not be read.*Not Found`));
  assert.equal(written(world.calls).length, 0);
  assert.ok(world.calls.includes("close"));
});

test("a guard shim that cannot be built ends the run with exit 3", async () => {
  const world = rig({ deps: { openShim: () => ({ problem: "gh is not on PATH" }) } });
  assert.equal(await main([], world.deps), EXIT.notRun);
  assert.match(world.err(), /gh is not on PATH/);
});

test("with no scenario registered the run records that, never an empty green section, and exits 3", async () => {
  const world = rig();
  assert.equal(await main([], world.deps), EXIT.notRun);
  assert.deepEqual(written(world.calls), [["write", "e2e-live", [{ name: "live scenarios", notRun: "no live scenario is registered" }]]]);
});

test("scenarios that hold run in order with the sandbox and the guarded gh, and one section is written", async () => {
  const contexts = [];
  const record = (name) => ({ name, run: async (context) => { contexts.push([name, context.sandbox, typeof context.gh]); return { checks: [{ name: "a", ok: true }, { name: "b", ok: true }] }; } });
  const world = rig({ deps: { scenarios: [record("plan sync"), record("pr loop")] } });
  assert.equal(await main([], world.deps), EXIT.ok);
  assert.deepEqual(contexts, [["plan sync", SANDBOX_REPO, "function"], ["pr loop", SANDBOX_REPO, "function"]]);
  assert.deepEqual(written(world.calls), [["write", "e2e-live", [
    { name: PREFLIGHT, total: 1, failed: 0, skipped: 0 },
    { name: "plan sync", total: 2, failed: 0, skipped: 0 },
    { name: "pr loop", total: 2, failed: 0, skipped: 0 },
    { name: "the live-guard stopped no call during the scenarios", total: 1, failed: 0, skipped: 0 },
  ]]]);
  assert.match(world.out(), /plan sync: passed/);
  assert.match(world.out(), /record: \/state\/record\.json/);
  assert.ok(world.calls.includes("close"));
});

test("a failed check fails the run with exit 1 and prints which one and why", async () => {
  const world = rig({ deps: { scenarios: [scenario("labels archive", [{ name: "the label is archived", ok: false, detail: "it is still listed" }])] } });
  assert.equal(await main([], world.deps), EXIT.failed);
  assert.match(world.out(), /labels archive: failed/);
  assert.match(world.out(), /FAIL: the label is archived: it is still listed/);
  assert.equal(written(world.calls)[0][2][1].failed, 1);
});

test("an unavailable step is recorded as not run with its reason, never as passed, and the run exits 3", async () => {
  const world = rig({ deps: { scenarios: [passing("pr loop"), { name: "merge queue", run: async () => ({ unavailable: "the plan has no merge queue" }) }] } });
  assert.equal(await main([], world.deps), EXIT.notRun);
  const entries = written(world.calls)[0][2];
  assert.deepEqual(entries[2], { name: "merge queue", notRun: "unavailable: the plan has no merge queue" });
  assert.match(world.out(), /merge queue: unavailable: the plan has no merge queue/);
});

test("a failed check outranks an unavailable step", async () => {
  const failing = scenario("pr loop", [{ name: "merged", ok: false, detail: "open" }]);
  const world = rig({ deps: { scenarios: [failing, { name: "merge queue", run: async () => ({ unavailable: "none" }) }] } });
  assert.equal(await main([], world.deps), EXIT.failed);
});

test("a scenario that throws is a failed check, and the next scenario still runs", async () => {
  const throwing = { name: "stacks", run: async () => { throw new Error("socket closed"); } };
  const world = rig({ deps: { scenarios: [throwing, passing("pr loop")] } });
  assert.equal(await main([], world.deps), EXIT.failed);
  const entries = written(world.calls)[0][2];
  assert.deepEqual(entries.slice(1, 3), [{ name: "stacks", total: 1, failed: 1, skipped: 0 }, { name: "pr loop", total: 1, failed: 0, skipped: 0 }]);
  assert.match(world.out(), /FAIL: the scenario ran: socket closed/);
});

test("a call that the guard aborted during the scenarios fails the run; the abort of the control read is not counted", async () => {
  const log = [{ argv: ["api", FOREIGN_READ[1]], decision: "abort", reason: "foreign" }];
  const quiet = rig({ deps: { scenarios: [passing("pr loop")] }, decisions: () => log });
  assert.equal(await main([], quiet.deps), EXIT.ok);
  const straying = { name: "pr loop", run: async () => { log.push({ argv: ["api", "repos/other/repo"], decision: "abort", reason: "not the sandbox" }); return { checks: [{ name: "it held", ok: true }] }; } };
  const failing = rig({ deps: { scenarios: [straying] }, decisions: () => log });
  assert.equal(await main([], failing.deps), EXIT.failed);
  assert.match(failing.out(), /FAIL: the guard stopped api repos\/other\/repo: not the sandbox/);
});
