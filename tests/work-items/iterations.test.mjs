import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { tempDir } from "./lib/files.mjs";
import { SKILL, load } from "./lib/load.mjs";

const iterations = await load("commands/iterations.mjs");
const { createFsAtomic, loadSinks } = await load("core/fs-atomic.mjs");
const { createWorkItems, withTools } = await load("providers/github/work-items.mjs");
const { readIterationField, writeIterations } = await load("providers/github/iterations.mjs");

const identity = { host: "github.com", owner: "o", repo: "r" };
const PROJECT = "https://github.com/orgs/acme/projects/3";
const sinks = loadSinks(join(SKILL, "assets", "sinks"));
const masker = { mask: async (text) => text, scan: async () => ({ hits: [] }) };
const START = Date.parse("2026-02-01T10:00:00Z");
const session = { id: "s1", client: "claude", agentKind: "main", parentId: null };
const slot = (id, title, startDate, duration = 14) => ({ id, title, startDate, duration });
const CONFIG = { duration: 14, startDay: 1, iterations: [slot("a", "Iteration 3", "2026-01-12"), slot("b", "Iteration 4", "2026-01-26")], completedIterations: [] };

function iterationStore({ configuration = CONFIG, found = true, echo = true } = {}) {
  const state = { configuration: structuredClone(configuration), writes: [], reads: [] };
  return withTools({
    state,
    iterationField: async (input) => {
      state.reads.push(input);
      return found ? { found: true, projectId: "P1", fieldId: "F1", name: input.name, configuration: structuredClone(state.configuration) } : { found: false, reason: "project 3 of acme was not found, or the token cannot read it" };
    },
    updateIterations: async (input) => {
      state.writes.push(input);
      if (echo) state.configuration = { ...state.configuration, iterations: input.iterations.map((item, index) => ({ id: `n${index}`, ...item })) };
      return structuredClone(state.configuration);
    },
  });
}

const ctxFor = (store, { home = tempDir("it-home-"), now = () => START, repo = "r", who = session } = {}) => ({
  workItems: store, identity: { ...identity, repo }, runtime: { home, now, session: who, masker, atomic: createFsAtomic({ sinks, masker }) },
});
const extend = (count, ...rest) => ["extend", "--count", String(count), "--project", PROJECT, ...rest];
const previewIdOf = (result) => result.data.previewId;
const previewFile = (ctx, id) => join(ctx.runtime.home, "previews", `${id}.json`);

test("the preview names the iterations to add, stores a preview and writes nothing", async () => {
  const store = iterationStore();
  const ctx = ctxFor(store);
  const result = await iterations.run(extend(2), ctx);
  assert.equal(result.exit, 0);
  assert.equal(store.state.writes.length, 0);
  assert.match(result.lines.join("\n"), /keeps 2 iterations and adds 2/);
  assert.match(result.lines.join("\n"), /Iteration 5 starts 2026-02-09 for 14 days/);
  assert.match(result.lines.join("\n"), /Iteration 6 starts 2026-02-23 for 14 days/);
  assert.match(previewIdOf(result), /^[0-9a-f]{16}$/);
  assert.ok(existsSync(previewFile(ctx, previewIdOf(result))));
  assert.match(result.lines.at(-1), new RegExp(`--apply ${previewIdOf(result)}`));
});

test("no confirmation, no change: a preview that is never applied creates no iteration", async () => {
  const store = iterationStore();
  const ctx = ctxFor(store);
  await iterations.run(extend(2), ctx);
  await iterations.run(extend(2), ctx);
  assert.equal(store.state.writes.length, 0);
  assert.equal(store.state.configuration.iterations.length, 2);
});

test("applying the stored preview writes the kept and the new iterations once and reads them back", async () => {
  const store = iterationStore();
  const ctx = ctxFor(store);
  const id = previewIdOf(await iterations.run(extend(2), ctx));
  const result = await iterations.run(extend(2, "--apply", id), ctx);
  assert.equal(result.exit, 0, result.lines.join("\n"));
  assert.equal(store.state.writes.length, 1);
  assert.deepEqual(store.state.writes[0], {
    fieldId: "F1", startDate: "2026-01-12", duration: 14,
    iterations: [
      { title: "Iteration 3", startDate: "2026-01-12", duration: 14 }, { title: "Iteration 4", startDate: "2026-01-26", duration: 14 },
      { title: "Iteration 5", startDate: "2026-02-09", duration: 14 }, { title: "Iteration 6", startDate: "2026-02-23", duration: 14 },
    ],
  });
  assert.match(result.lines.join("\n"), /read back: 4 active iterations/);
});

test("an unknown, malformed, edited, expired or foreign preview is refused and nothing is written", async () => {
  const store = iterationStore();
  const ctx = ctxFor(store);
  const id = previewIdOf(await iterations.run(extend(2), ctx));
  const refusals = [
    [extend(2, "--apply", "0123456789abcdef"), ctx, /there is no iterations preview/],
    [extend(2, "--apply", "../../etc/passwd"), ctx, /there is no iterations preview/],
    [extend(2, "--apply", id.toUpperCase()), ctx, /there is no iterations preview/],
    [extend(3, "--apply", id), ctx, /another project, field or count/],
    [extend(2, "--apply", id, "--field", "Sprint"), ctx, /no iterations preview|another project/],
    [extend(2, "--apply", id), ctxFor(store, { home: ctx.runtime.home, now: () => START + 31 * 60 * 1000 }), /older than 30 minutes/],
    [extend(2, "--apply", id), ctxFor(store, { home: ctx.runtime.home, repo: "other" }), /another repository/],
    [extend(2, "--apply", id), ctxFor(store, { home: ctx.runtime.home, who: { ...session, id: "s2" } }), /another session/],
  ];
  for (const [args, context, pattern] of refusals) {
    const result = await iterations.run(args, context);
    assert.equal(result.exit, 1, args.join(" "));
    assert.match(result.lines.join("\n"), pattern, args.join(" "));
  }
  const stored = JSON.parse(readFileSync(previewFile(ctx, id), "utf8"));
  stored.added[0].startDate = "2030-01-01";
  writeFileSync(previewFile(ctx, id), JSON.stringify(stored));
  const edited = await iterations.run(extend(2, "--apply", id), ctx);
  assert.equal(edited.exit, 1);
  assert.match(edited.lines.join("\n"), /edited|malformed|digest/);
  assert.equal(store.state.writes.length, 0);
});

test("a field that changed after the preview is refused, and a second apply of a spent preview is refused too", async () => {
  const store = iterationStore();
  const ctx = ctxFor(store);
  const id = previewIdOf(await iterations.run(extend(2), ctx));
  store.state.configuration.iterations.push(slot("c", "Iteration 5", "2026-02-09"));
  const changed = await iterations.run(extend(2, "--apply", id), ctx);
  assert.equal(changed.exit, 1);
  assert.match(changed.lines.join("\n"), /changed after the preview/);
  assert.equal(store.state.writes.length, 0);
  store.state.configuration.iterations.pop();
  assert.equal((await iterations.run(extend(2, "--apply", id), ctx)).exit, 0);
  const again = await iterations.run(extend(2, "--apply", id), ctx);
  assert.equal(again.exit, 1);
  assert.equal(store.state.writes.length, 1);
});

test("a write the project does not reflect exits 1 and shows what it holds", async () => {
  const store = iterationStore({ echo: false });
  const ctx = ctxFor(store);
  const id = previewIdOf(await iterations.run(extend(1), ctx));
  const result = await iterations.run(extend(1, "--apply", id), ctx);
  assert.equal(result.exit, 1);
  assert.match(result.lines.join("\n"), /read-back does not match/);
  assert.match(result.lines.join("\n"), /wanted 3 active iterations, found 2/);
});

test("a missing project, a missing field and a field with nothing to continue from stop before any preview", async () => {
  const missing = ctxFor(iterationStore({ found: false }));
  const none = await iterations.run(extend(1), missing);
  assert.equal(none.exit, 1);
  assert.match(none.lines[0], /^refused: project 3 of acme/);
  const empty = ctxFor(iterationStore({ configuration: { duration: 14, startDay: 1, iterations: [], completedIterations: [] } }));
  const result = await iterations.run(extend(1), empty);
  assert.equal(result.exit, 1);
  assert.match(result.lines[0], /no iteration to continue from/);
  assert.equal(existsSync(join(empty.runtime.home, "previews")) ? readdirSync(join(empty.runtime.home, "previews")).length : 0, 0);
});

test("usage errors exit 2 and reach no project", async () => {
  const store = iterationStore();
  const ctx = ctxFor(store);
  const bad = [
    [], ["extend"], ["other"], ["extend", "extra", "--count", "1", "--project", PROJECT],
    extend(0), extend(53), extend("1.5"), extend("abc"), extend("-1"),
    ["extend", "--count", "1"],
    ["extend", "--count", "1", "--project", "http://github.com/orgs/acme/projects/3"],
    ["extend", "--count", "1", "--project", "https://evil.example/orgs/acme/projects/3"],
    ["extend", "--count", "1", "--project", "https://github.com/acme/projects/3"],
    ["extend", "--count", "1", "--project", "https://github.com/orgs/acme/projects/x"],
    ["extend", "--count", "1", "--project", "not a url"],
    extend(1, "--field", "$(touch x)"), extend(1, "--field", "a'b"), extend(1, "--field", "x".repeat(51)), extend(1, "--field", ""),
    extend(1, "--apply"), extend(1, "--bogus"),
  ];
  for (const args of bad) assert.equal((await iterations.run(args, ctx)).exit, 2, JSON.stringify(args));
  assert.equal((await iterations.run(extend(1), { workItems: null, identity })).exit, 2);
  assert.equal((await iterations.run(extend(1), { identity })).exit, 2);
  assert.deepEqual(store.state.reads, []);
});

test("a user project, a view link and a URL with credentials resolve to the plain project", async () => {
  const store = iterationStore();
  const ctx = ctxFor(store);
  const user = await iterations.run(["extend", "--count", "1", "--project", "https://github.com/users/me/projects/2/views/1?pane=issue"], ctx);
  assert.equal(user.exit, 0);
  assert.deepEqual(store.state.reads[0], { owner: "me", number: 2, name: "Iteration", org: false });
  assert.match(user.lines[0], /https:\/\/github\.com\/users\/me\/projects\/2 field Iteration/);
  const credentials = await iterations.run(["extend", "--count", "1", "--project", "https://name:secret@github.com/orgs/acme/projects/3"], ctx);
  assert.equal(credentials.lines.join("\n").includes("secret"), false);
  assert.deepEqual(store.state.reads[1], { owner: "acme", number: 3, name: "Iteration", org: true });
});

test("the apply line keeps a non-default field name quoted", async () => {
  const ctx = ctxFor(iterationStore());
  const result = await iterations.run(extend(1, "--field", "Sprint 2"), ctx);
  assert.match(result.lines.at(-1), /--field 'Sprint 2' --apply [0-9a-f]{16}/);
});

test("the provider tools pick the owner kind, read the field and refuse a reply without it", async () => {
  const calls = [];
  const configuration = { duration: 14, startDay: 1, iterations: [], completedIterations: [] };
  const query = (answers) => async (name, variables) => {
    calls.push({ name, variables });
    return answers(name, variables);
  };
  const orgAnswer = { organization: { projectV2: { id: "P1", field: { __typename: "ProjectV2IterationField", id: "F1", name: "Iteration", configuration } } } };
  const found = await readIterationField(query(() => orgAnswer), { owner: "acme", number: 3, name: "Iteration", org: true });
  assert.deepEqual(found, { found: true, projectId: "P1", fieldId: "F1", name: "Iteration", configuration });
  assert.deepEqual(calls[0], { name: "iteration-field", variables: { owner: "acme", number: 3, name: "Iteration", org: true } });
  const noProject = await readIterationField(query(() => ({ user: null })), { owner: "me", number: 9, name: "Iteration", org: false });
  assert.equal(noProject.found, false);
  const wrongKind = await readIterationField(query(() => ({ user: { projectV2: { id: "P", field: { __typename: "ProjectV2SingleSelectField" } } } })), { owner: "me", number: 1, name: "Status", org: false });
  assert.match(wrongKind.reason, /no iteration field named "Status"/);
  const absent = await readIterationField(query(() => ({ user: { projectV2: { id: "P", field: null } } })), { owner: "me", number: 1, name: "Iteration", org: false });
  assert.equal(absent.found, false);
  const input = { fieldId: "F1", startDate: "2026-01-12", duration: 14, iterations: [{ title: "Iteration 1", startDate: "2026-01-12", duration: 14 }] };
  const wrote = await writeIterations(query(() => ({ updateProjectV2Field: { projectV2Field: { __typename: "ProjectV2IterationField", id: "F1", configuration } } })), input);
  assert.deepEqual(wrote, configuration);
  assert.deepEqual(calls.at(-1).variables, { input: { fieldId: "F1", iterationConfiguration: { startDate: "2026-01-12", duration: 14, iterations: input.iterations } } });
  await assert.rejects(writeIterations(query(() => ({ updateProjectV2Field: { projectV2Field: { __typename: "ProjectV2Field" } } })), input), /did not return the iteration field/);
});

test("the store sends the iteration documents through its own transport", async () => {
  const seen = [];
  const transport = {
    graphql: async (document, variables) => {
      seen.push({ document, variables });
      return { body: { data: { organization: { projectV2: { id: "P1", field: { __typename: "ProjectV2IterationField", id: "F1", name: "Iteration", configuration: CONFIG } } } } } };
    },
    rest: async () => ({ body: {} }),
  };
  const store = createWorkItems({ transport, identity });
  const found = await store.iterationField({ owner: "acme", number: 3, name: "Iteration", org: true });
  assert.equal(found.fieldId, "F1");
  assert.match(seen[0].document, /ProjectV2IterationField/);
  assert.deepEqual(seen[0].variables, { owner: "acme", number: 3, name: "Iteration", org: true });
});

test("the refusals that point to the maintenance command name calmer help --all", async () => {
  const store = iterationStore();
  const ctx = ctxFor(store);
  const id = previewIdOf(await iterations.run(extend(2), ctx));
  const unknown = await iterations.run(extend(2, "--apply", "0123456789abcdef"), ctx);
  assert.match(unknown.lines.join("\n"), /run calmer iterations extend without --apply first .*calmer help --all/);
  assert.ok(id.length > 0);
});
