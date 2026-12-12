import assert from "node:assert/strict";
import { test } from "node:test";
import { EXIT, main } from "../../e2e/live/run.mjs";
import { SANDBOX_SLUG } from "../../e2e/live/identity.mjs";
import { restCall } from "../../e2e/live/rest.mjs";
import { STANDING_RULESET, preflightOutcome, readRulesets, standingChecks, targetsDefault } from "../../e2e/live/rulesets.mjs";
import { checker } from "../../e2e/live/kit.mjs";
import { ABORT_EXIT, FOREIGN_READ, SANDBOX_REPO } from "../helpers/live-guard.mjs";
import { QUEUE_PARAMETERS, failed, httpError, names, ok, rule, ruleset, withoutRule } from "./live-fixtures.mjs";

const REPO = `repos/${SANDBOX_SLUG}`;

function sandboxGh({ rulesets = [ruleset()], rerun = httpError(403, "Resource not accessible by personal access token"), calls = [] } = {}) {
  return (args) => {
    const method = args[args.indexOf("-X") + 1];
    const path = args.at(-1);
    calls.push(`${method} ${path}`);
    if (method === "GET" && path === `${REPO}/rulesets?per_page=100`) return ok(rulesets.map(({ id, name, target, enforcement }) => ({ id, name, target, enforcement })));
    const detail = /\/rulesets\/(\d+)$/.exec(path);
    if (method === "GET" && detail) return ok(rulesets.find((entry) => String(entry.id) === detail[1]));
    if (method === "POST" && path === `${REPO}/actions/runs/1/rerun-failed-jobs`) return rerun;
    return httpError(404, "Not Found");
  };
}

const preflight = (options) => preflightOutcome({ call: restCall(sandboxGh(options)), defaultBranch: "main" }).checks;

test("a sandbox whose ruleset holds the rules of the default branch and refuses the rerun passes every check", () => {
  const checks = preflight();
  assert.deepEqual(failed(checks), []);
  assert.match(names(checks), /pull_request/);
  assert.match(names(checks), /non_fast_forward/);
  assert.match(names(checks), /deletion/);
  assert.match(names(checks), /required_status_checks/);
});

test("a ruleset without a wanted rule, or with a required status check, fails the check that names that rule", () => {
  for (const type of ["pull_request", "non_fast_forward", "deletion"]) {
    const found = failed(preflight({ rulesets: [withoutRule(type)] }));
    assert.equal(found.length, 1, type);
    assert.match(found[0].name, new RegExp(type));
    assert.match(found[0].detail, /docs\/dev\/sandbox\.md/);
  }
  const required = failed(preflight({ rulesets: [ruleset({ rules: [...ruleset().rules, rule("required_status_checks", { required_status_checks: [{ context: "ci" }] })] })] }));
  assert.equal(required.length, 1);
  assert.match(required[0].name, /required_status_checks/);
});

test("a ruleset that is not active, that an actor can bypass, or that targets another branch fails", () => {
  assert.match(names(failed(preflight({ rulesets: [ruleset({ enforcement: "evaluate" })] }))), /is active/);
  assert.match(names(failed(preflight({ rulesets: [ruleset({ current_user_can_bypass: "always" })] }))), /bypass/);
  assert.match(names(failed(preflight({ rulesets: [ruleset({ bypass_actors: [{ actor_id: 5, actor_type: "RepositoryRole", bypass_mode: "always" }] })] }))), /bypass/);
  const elsewhere = failed(preflight({ rulesets: [ruleset({ conditions: { ref_name: { include: ["refs/heads/release"], exclude: [] } } })] }));
  assert.match(names(elsewhere), /a ruleset targets the default branch/);
  assert.equal(failed(preflight({ rulesets: [] })).length, 1);
});

test("a ruleset list that cannot be read fails with the words of the server, and a plan-gated list is recorded unavailable", () => {
  const refused = preflightOutcome({ call: restCall(() => httpError(500, "Server Error")), defaultBranch: "main" });
  const reads = failed(refused.checks).filter((check) => /rulesets of the sandbox were read/.test(check.name));
  assert.equal(reads.length, 1);
  assert.match(reads[0].detail, /Server Error/);
  const gated = preflightOutcome({ call: restCall(() => httpError(403, "Upgrade to GitHub Pro or make this repository public to enable this feature.")), defaultBranch: "main" });
  assert.match(gated.unavailable, /Upgrade to GitHub Pro/);
  assert.equal(gated.checks, undefined);
});

test("rerun-failed-jobs that is accepted or answered as not found shows a token with Actions write and fails", () => {
  const notFound = failed(preflight({ rerun: httpError(404, "Not Found") }));
  assert.equal(notFound.length, 1);
  assert.match(notFound[0].name, /Actions write/);
  assert.match(notFound[0].detail, /not found/);
  assert.match(failed(preflight({ rerun: ok({}) }))[0].detail, /accepted/);
});

test("the standing ruleset must be listed, hold a squash merge queue, and keep a lone entry waiting", () => {
  const run = (rulesets) => {
    const { checks, check } = checker();
    standingChecks({ rulesets, defaultBranch: "main", check });
    return checks;
  };
  assert.deepEqual(failed(run([ruleset()])), []);
  const missing = failed(run([ruleset({ name: "other" })]));
  assert.equal(missing.length, 1);
  assert.match(missing[0].name, new RegExp(STANDING_RULESET));
  assert.match(missing[0].detail, /docs\/dev\/sandbox\.md/);
  assert.match(names(failed(run([withoutRule("merge_queue")]))), /merge_queue/);
  const merged = ruleset({ rules: [rule("merge_queue", { ...QUEUE_PARAMETERS, merge_method: "MERGE" })] });
  assert.match(names(failed(run([merged]))), /squash/i);
  const lone = ruleset({ rules: [rule("merge_queue", { ...QUEUE_PARAMETERS, min_entries_to_merge: 1 })] });
  assert.match(failed(run([lone]))[0].detail, /min_entries_to_merge is 1/);
  const quick = ruleset({ rules: [rule("merge_queue", { ...QUEUE_PARAMETERS, min_entries_to_merge_wait_minutes: 0 })] });
  assert.match(failed(run([quick]))[0].detail, /min_entries_to_merge_wait_minutes is 0/);
});

function rig({ gh, scenarioRuns, repository = { default_branch: "main" } }) {
  const out = [];
  const written = [];
  const deps = {
    env: { PATH: "/bin", GH_CONFIG_DIR: "/agent-settings" },
    out: (text) => out.push(text),
    err: () => {},
    record: { guard: () => {}, write: (section, entries) => (written.push(...entries), { path: "/state/record.json" }) },
    tokenProblems: () => [],
    defaultLoginNotice: () => null,
    openShim: () => ({
      runGh: (args, options) => (args[1] === FOREIGN_READ[1] ? { status: ABORT_EXIT, stdout: "", stderr: "live-guard: abort" } : args[1] === `repos/${SANDBOX_REPO}` ? ok(repository) : gh(args, options)),
      decisions: () => [],
      close: () => {},
    }),
    scenarios: [{ name: "pr loop", run: async () => (scenarioRuns.push("pr loop"), { checks: [{ name: "it held", ok: true }] }) }],
  };
  return { deps, out: () => out.join(""), written };
}

test("a wrong ruleset fails the run with exit 1 before any scenario, names the rule and writes nothing to the sandbox", async () => {
  const calls = [];
  const scenarioRuns = [];
  const world = rig({ gh: sandboxGh({ rulesets: [withoutRule("non_fast_forward")], calls }), scenarioRuns });
  assert.equal(await main([], world.deps), EXIT.failed);
  assert.deepEqual(scenarioRuns, []);
  assert.match(world.out(), /FAIL: the rulesets of the default branch have a non_fast_forward rule/);
  assert.match(world.out(), /No scenario ran: the sandbox is not as the merge steps need it/);
  assert.deepEqual(calls.filter((call) => !call.startsWith("GET ")), [`POST ${REPO}/actions/runs/1/rerun-failed-jobs`]);
  assert.equal(world.written[0].failed, 1);
  assert.match(world.written[0].name, /rulesets/);
});

test("a ruleset as the merge steps need it lets the scenarios run and records the check as passed", async () => {
  const scenarioRuns = [];
  const world = rig({ gh: sandboxGh(), scenarioRuns });
  assert.equal(await main([], world.deps), EXIT.ok);
  assert.deepEqual(scenarioRuns, ["pr loop"]);
  assert.equal(world.written[0].failed, 0);
  assert.ok(world.written[0].total >= 6);
});

test("a ruleset counts for the default branch when it targets branches, names that branch and does not exclude it", () => {
  const targets = (target, include, exclude = []) => targetsDefault({ target, conditions: { ref_name: { include, exclude } } }, "trunk");
  for (const include of [["~DEFAULT_BRANCH"], ["~ALL"], ["refs/heads/trunk"], ["refs/heads/release", "refs/heads/trunk"]]) assert.equal(targets("branch", include), true, include.join());
  assert.equal(targets("tag", ["~DEFAULT_BRANCH"]), false);
  assert.equal(targets("push", ["~ALL"]), false);
  assert.equal(targets("branch", ["refs/heads/release"]), false);
  assert.equal(targets("branch", []), false);
  for (const exclude of ["~DEFAULT_BRANCH", "~ALL", "refs/heads/trunk"]) assert.equal(targets("branch", ["~ALL"], [exclude]), false, exclude);
});

test("a ruleset list that is no array, holds an entry without an id, or whose detail cannot be read is not a read", () => {
  const attempt = (run) => {
    try {
      return run();
    } catch (error) {
      return { ok: "threw", detail: error.message };
    }
  };
  const read = (listed, detail = httpError(404, "Not Found")) => attempt(() => readRulesets(restCall((args) => (args.at(-1) === `${REPO}/rulesets?per_page=100` ? listed : detail))));
  const notArray = read(ok({ id: 7 }));
  assert.equal(notArray.ok, false);
  assert.match(notArray.detail, /not a JSON array/);
  const noId = read(ok([{ name: "no id" }]));
  assert.equal(noId.ok, false);
  assert.match(noId.detail, /no numeric id/);
  const noDetail = read(ok([{ id: 7 }]), httpError(500, "Server Error"));
  assert.equal(noDetail.ok, false);
  assert.match(noDetail.detail, /ruleset 7: .*Server Error/);
  const whole = read(ok([{ id: 7 }]), ok(ruleset({ id: 7 })));
  assert.deepEqual([whole.ok, whole.rulesets.map((entry) => entry.id)], [true, [7]]);
});

test("every ruleset of the default branch is judged, and a rule counts only when a ruleset of that branch holds it", () => {
  const second = (changes) => ruleset({ id: 43, name: "second", ...changes });
  const bypass = failed(preflight({ rulesets: [ruleset(), second({ current_user_can_bypass: "always" })] }));
  assert.match(names(bypass), /the ruleset second lets nobody bypass it/);
  const release = second({ conditions: { ref_name: { include: ["refs/heads/release"], exclude: [] } }, rules: [rule("non_fast_forward")] });
  const stripped = failed(preflight({ rulesets: [withoutRule("non_fast_forward"), release] }));
  assert.equal(stripped.length, 1);
  assert.match(stripped[0].name, /non_fast_forward/);
});

test("the default branch of the run is the one the sandbox names, and an unnamed one accepts no ruleset that names main", async () => {
  const guarding = (branch) => sandboxGh({ rulesets: [ruleset({ conditions: { ref_name: { include: [`refs/heads/${branch}`], exclude: [] } } })] });
  const named = rig({ gh: guarding("trunk"), scenarioRuns: [], repository: { default_branch: "trunk" } });
  assert.equal(await main([], named.deps), EXIT.ok);
  const unnamed = rig({ gh: guarding("main"), scenarioRuns: [], repository: {} });
  assert.equal(await main([], unnamed.deps), EXIT.failed);
});

test("a plan-gated ruleset list is recorded unavailable, the scenarios still run and the exit is not-run", async () => {
  const scenarioRuns = [];
  const world = rig({ gh: () => httpError(403, "Upgrade to GitHub Pro or make this repository public to enable this feature."), scenarioRuns });
  assert.equal(await main([], world.deps), EXIT.notRun);
  assert.deepEqual(scenarioRuns, ["pr loop"]);
  assert.match(world.written[0].notRun, /^unavailable: .*Upgrade to GitHub Pro/);
  assert.match(world.out(), /: unavailable: .*Upgrade to GitHub Pro/);
});

test("a preflight verdict that holds neither checks nor an unavailable note stops the run before any scenario", async () => {
  const scenarioRuns = [];
  const world = rig({ gh: sandboxGh(), scenarioRuns });
  await assert.rejects(main([], { ...world.deps, preflight: () => ({}) }));
  assert.deepEqual(scenarioRuns, []);
  assert.deepEqual(world.written, []);
});
