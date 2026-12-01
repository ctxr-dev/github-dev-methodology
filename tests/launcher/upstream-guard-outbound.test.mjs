import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { createOutbound } from "../../plugins/calmer/skills/calmer/scripts/clients/secret-hooks.mjs";
import { kitOf } from "../../plugins/calmer/skills/calmer/scripts/clients/secrets/kit.mjs";
import { FIX_RECORD, OWN_REPO, SECRET_REPO, UPSTREAM, upstreamWorld } from "./lib/upstream-world.mjs";

const STOP = "The text holds the name of one of your repositories. Take it out, then try again.";
const SAY = `see ${SECRET_REPO}`;
const ask = (command, id = "gh-issue-comment", cls = "gh-text") => ({ class: cls, id, text: command, tiers: [1, 2] });
const anchored = (verdict) => verdict.kind === "anchored" && verdict.reason.includes(STOP);

test("the outbound guard denies a private name in a text to the upstream with the stop text on every client", async (t) => {
  const world = await upstreamWorld(t);
  const request = ask(`gh issue comment 7 -R ${UPSTREAM} -b "${SAY}"`);
  for (const [client, hasUI] of [["claude", false], ["claude", true], ["codex", false], ["omp", true], ["omp", false]]) {
    const verdict = await createOutbound({ client, ports: world.ports({ hasUI }) })(request);
    assert.equal(anchored(verdict), true, `${client} ${hasUI} -> ${JSON.stringify(verdict)}`);
    assert.equal(JSON.stringify(verdict).includes(SECRET_REPO), false);
  }
});

test("a target that the call names in a form that cannot be mapped counts as the upstream", async (t) => {
  const world = await upstreamWorld(t);
  const outbound = createOutbound({ client: "claude", ports: world.ports() });
  const calls = [
    ask(`gh api repositories/1234/issues/7/comments -f body="${SAY}"`, "gh-api-write", "gh-api"),
    ask(`gh issue comment 7 -R "$UPSTREAM_REPO" -b "${SAY}"`),
    ask(`gh issue comment 7 --repo=$UPSTREAM_REPO -b "${SAY}"`),
    ask(`GH_REPO=$UPSTREAM_REPO gh issue comment 7 -b "${SAY}"`),
    ask(`gh issue comment 7 -R github.com/${UPSTREAM} -b "${SAY}"`),
  ];
  for (const request of calls) assert.equal(anchored(await outbound(request)), true, request.text);
});

test("a call that names a repository of the user is never read as unknown", async (t) => {
  const world = await upstreamWorld(t);
  const outbound = createOutbound({ client: "claude", ports: world.ports() });
  const calls = [
    ask(`gh issue comment 7 -R ${OWN_REPO} -b "${SAY}"`),
    ask(`GH_REPO=${OWN_REPO} gh issue comment 7 -b "${SAY}"`),
    ask(`gh issue comment 7 --repo=${OWN_REPO} -b "${SAY}"`),
    ask(`gh api repos/${OWN_REPO}/issues/7/comments -f body="${SAY}"`, "gh-api-write", "gh-api"),
  ];
  for (const request of calls) assert.deepEqual(await outbound(request), { kind: "clean" }, request.text);
});

test("an MCP call holds its strings once: the settings are read for the whole call and not for each field", async (t) => {
  const world = await upstreamWorld(t);
  const reads = [];
  const exec = { run: (tool, args, options) => (reads.push(args), world.exec.run(tool, args, options)) };
  const fields = Object.fromEntries(Array.from({ length: 12 }, (_, index) => [`field${index}`, `value ${index}`]));
  const verdict = await createOutbound({ client: "claude", ports: world.ports({ exec }) })({ class: "mcp", id: "mcp", name: "mcp__x__y", fields: { owner: "ctxr-dev", repo: "calmer", ...fields, body: SAY }, tiers: [1, 2] });
  assert.equal(anchored(verdict), true);
  assert.equal(reads.filter((args) => args.includes("--get-all")).length, 2);
});

test("the guard reads no switch: a switch file and the Calmer variables in the environment change nothing", async (t) => {
  const world = await upstreamWorld(t);
  writeFileSync(join(world.home, "state", "switch.json"), JSON.stringify({ v: 1, guard: { until: "2999-01-01T00:00:00.000Z" }, secrets: { until: "2999-01-01T00:00:00.000Z" } }));
  const env = { CALMER_GUARD: "off", CALMER_SECRETS: "off" };
  const verdict = await createOutbound({ client: "claude", ports: world.ports({ env }) })(ask(`gh issue comment 7 -R ${UPSTREAM} -b "${SAY}"`));
  assert.equal(anchored(verdict), true, JSON.stringify(verdict));
});

test("the extra check of the ports still runs after the guard, and the guard answers first", async (t) => {
  const world = await upstreamWorld(t);
  const seen = [];
  const extraCheck = async (given) => (seen.push(given.text), { denied: true, reason: "a port check" });
  const outbound = createOutbound({ client: "claude", ports: world.ports({ extraCheck }) });
  const clean = await outbound(ask(`gh issue comment 7 -R ${UPSTREAM} -b "the fix is in"`));
  assert.deepEqual(clean, { kind: "anchored", reason: "a port check" });
  const private1 = await outbound(ask(`gh issue comment 7 -R ${UPSTREAM} -b "${SAY}"`));
  assert.equal(anchored(private1), true);
  assert.deepEqual(seen, ["the fix is in"]);
});

test("the kit carries the exec of the ports", async (t) => {
  const world = await upstreamWorld(t);
  const ports = world.ports();
  assert.equal(kitOf(ports).exec, ports.exec);
});

test("the logins of the records are public, so a thanks to the user's own login is not a private name", async (t) => {
  const settings = { "review.reviewers": { me: { kind: "human", who: "patricia-pat" } } };
  const world = await upstreamWorld(t, { settings });
  const request = ask(`gh issue comment 7 -R ${UPSTREAM} -b "thanks patricia-pat"`);
  assert.deepEqual(await createOutbound({ client: "claude", ports: world.ports() })(request), { kind: "clean" });
  const other = await upstreamWorld(t, { settings, records: [{ ...FIX_RECORD, login: "someone-else" }] });
  const verdict = await createOutbound({ client: "claude", ports: other.ports() })(request);
  assert.equal(verdict.kind, "anchored");
  assert.match(verdict.reason, /a login from your Calmer settings/);
});

test("a heredoc body is read only for a send to the upstream", async (t) => {
  const world = await upstreamWorld(t);
  const outbound = createOutbound({ client: "claude", ports: world.ports() });
  const heredoc = (head) => ask(`${head} <<'EOF'\n${SAY}\nEOF`);
  assert.equal(anchored(await outbound(heredoc(`gh pr comment 7 -R ${UPSTREAM} --body-file -`))), true);
  assert.notEqual((await outbound(heredoc(`gh pr comment 7 -R ${OWN_REPO} --body-file -`))).kind, "anchored");
  assert.notEqual((await outbound(heredoc("cat"))).kind, "anchored");
  assert.equal(anchored(await outbound(heredoc(`GH_REPO=${UPSTREAM} gh pr comment 7 --body-file -`))), true);
});

test("a call with no exec of its own cannot judge and says so, and a call with no record never needs one", async (t) => {
  const world = await upstreamWorld(t);
  const blind = createOutbound({ client: "claude", ports: world.ports({ exec: undefined }) });
  await assert.rejects(() => blind(ask(`gh issue comment 7 -R ${UPSTREAM} -b "${SAY}"`)));
  const bare = await upstreamWorld(t, { records: [] });
  const quiet = createOutbound({ client: "claude", ports: bare.ports({ exec: undefined }) });
  assert.deepEqual(await quiet(ask(`gh issue comment 7 -R ${UPSTREAM} -b "${SAY}"`)), { kind: "clean" });
});
