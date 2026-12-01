import assert from "node:assert/strict";
import { test } from "node:test";
import { REASON_MAX } from "../../plugins/calmer/skills/calmer/scripts/core/launcher-contract.mjs";
import { rows } from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-sentinel.mjs";
import { unwrap } from "../../plugins/calmer/skills/calmer/scripts/core/authority/unwrap.mjs";

const [vanishedRow, restoreRow] = rows;
const unitOf = (text) => unwrap(text, {}).units[0];
const classesOf = (table, protectedPath = false) => (unit) => ({ locks: table[unit.text] ?? [], protectedPath });
const vanished = (table = {}, extra = {}) => ({ settingsState: "vanished", client: "claude", classify: classesOf(table), ...extra });
const protectedCall = (extra = {}) => vanished({}, { classify: classesOf({}, true), ...extra });
const MERGE_CLASS_CALLS = { "gh pr merge 5": ["merge"], "gh pr merge 5 --auto": ["auto_merge"], "gh pr edit 5 --title x": ["pr"], "git push origin main": ["push", "merge"], "calmer merge": ["merge"], "gh api graphql -f query=x": ["pr"] };
const LOCKED_CALLS = { "git commit -m x": ["commit"], "git push origin feature": ["push"], "git push origin feature ; touch x": ["push"] };
const CODEX_ASK = "vanished-settings: Calmer's settings vanished: run calmer doctor in a terminal. Codex cannot ask you here, so this action is blocked until then.";

test("the module exports the vanished-settings row and the restore row", () => {
  assert.deepEqual(rows.map((row) => row.id), ["vanished-settings", "vanished-restore"]);
});

test("a merge-class or pull request call is denied on every client in the vanished state", async () => {
  for (const client of ["claude", "codex", "omp", undefined]) {
    for (const text of Object.keys(MERGE_CLASS_CALLS)) {
      const hit = await vanishedRow.match(unitOf(text), vanished(MERGE_CLASS_CALLS, { client }));
      assert.deepEqual([hit?.decision, hit?.rule, hit?.mapped], ["deny", "vanished-settings", true], `${client}: ${text}`);
      assert.equal(hit.reason, "vanished-settings: Blocked: Calmer's settings vanished: run calmer doctor in a terminal. This action may be one you locked, and a quick Yes must not answer for a lock you may have set to Never. It stays blocked until the settings are back.");
    }
  }
});

test("any other locked call or a protected path asks in the vanished state with the action that the client mapping needs", async () => {
  for (const text of Object.keys(LOCKED_CALLS)) {
    const hit = await vanishedRow.match(unitOf(text), vanished(LOCKED_CALLS));
    assert.deepEqual([hit?.decision, hit?.rule, hit?.mapped], ["ask", "vanished-settings", undefined], text);
    assert.equal(hit.action, "run this call while Calmer's settings are missing");
    assert.equal(hit.reason, "vanished-settings: Calmer's settings vanished: run calmer doctor. Calmer asks because your locks and answers are stored in those settings, so when they are missing it cannot know what you want and will not guess.");
  }
  const protectedHit = await vanishedRow.match(unitOf("rm ~/.calmer/config.json"), protectedCall());
  assert.deepEqual([protectedHit.decision, protectedHit.rule], ["ask", "vanished-settings"]);
});

test("Codex cannot ask, so the same calls are denied with the approved Codex wording", async () => {
  for (const text of Object.keys(LOCKED_CALLS)) {
    const hit = await vanishedRow.match(unitOf(text), vanished(LOCKED_CALLS, { client: "codex" }));
    assert.deepEqual([hit?.decision, hit?.rule, hit?.mapped], ["deny", "vanished-settings", true], text);
    assert.equal(hit.reason, CODEX_ASK);
  }
  const protectedHit = await vanishedRow.match(unitOf("rm ~/.calmer/config.json"), protectedCall({ client: "codex" }));
  assert.equal(protectedHit.reason, CODEX_ASK);
});

test("every other call passes in the vanished state, a classification with no protected path included", async () => {
  for (const text of ["git status", "ls", "echo hi", "gh pr checks 5", "git diff"]) assert.equal(await vanishedRow.match(unitOf(text), vanished({})), null, text);
  for (const protectedPath of [undefined, null, false]) assert.equal(await vanishedRow.match(unitOf("ls"), vanished({}, { classify: () => ({ locks: [], protectedPath }) })), null, String(protectedPath));
});

test("the protected path of the classification is the one of the unit that is judged", async () => {
  const byUnit = (id) => ({ classify: (unit) => ({ locks: [], protectedPath: unit.id === id }) });
  const [outer, inner] = unwrap("sh -c 'ls'", {}).units;
  assert.equal(await vanishedRow.match(outer, vanished({}, byUnit(inner.id))), null);
  assert.equal((await vanishedRow.match(inner, vanished({}, byUnit(inner.id)))).decision, "ask");
});

test("the state decides: a configured machine and a never-configured one see no vanished row and no classification", async () => {
  const strict = { client: "claude", classify: () => { throw new Error("classify must not run"); } };
  for (const settingsState of ["configured", "never-configured", undefined, "Vanished", ""]) {
    for (const row of rows) assert.equal(await row.match(unitOf("gh pr merge 5"), { ...strict, settingsState }), null, String(settingsState));
  }
});

test("a repo that is not set up and every configured authority change nothing, because the rule aims at the machine", async () => {
  const plain = await vanishedRow.match(unitOf("gh pr merge 5"), vanished(MERGE_CLASS_CALLS));
  for (const config of [{ setUp: false }, { setUp: true, permissions: { merge: "scoped", pr: "never" } }, undefined, null]) {
    assert.deepEqual(await vanishedRow.match(unitOf("gh pr merge 5"), vanished(MERGE_CLASS_CALLS, { config })), plain);
  }
  assert.equal((await vanishedRow.match(unitOf("git commit -m x"), vanished(LOCKED_CALLS, { config: { setUp: false } }))).decision, "ask");
});

test("a locked token in interpreter text asks and never denies and a hit in script text keeps its deny", async () => {
  const interpreter = { kind: "interpreter-text", call: null, text: "os.system('gh pr merge 5')" };
  const script = { ...unitOf("gh pr merge 5"), kind: "script-text" };
  const context = vanished({}, { classify: () => ({ locks: ["merge"], protectedPath: false }) });
  assert.equal((await vanishedRow.match(interpreter, context)).decision, "ask");
  assert.equal((await vanishedRow.match(script, context)).decision, "deny");
  assert.equal((await vanishedRow.match(interpreter, { ...context, client: "codex" })).decision, "deny");
});

test("a context with no classification cannot be judged and fails loudly", async () => {
  await assert.rejects(async () => vanishedRow.match(unitOf("gh pr merge 5"), { settingsState: "vanished" }), TypeError);
  await assert.rejects(async () => vanishedRow.match(unitOf("gh pr merge 5"), { settingsState: "vanished", lockClasses: () => [] }), TypeError);
  assert.equal(await vanishedRow.match(unitOf("gh pr merge 5"), { settingsState: "configured" }), null);
});

test("the reasons echo nothing of the call and nothing else of the context changes the answer", async () => {
  const text = "gh pr merge 5 --body zz-marker-word ghp_abcdefghijklmnopqrstuvwxyz0123456789";
  const classes = { [text]: ["merge"] };
  const plain = await vanishedRow.match(unitOf(text), vanished(classes));
  for (const marker of ["zz-marker-word", "ghp_", "gh pr merge"]) assert.equal(plain.reason.includes(marker), false, marker);
  const varied = [{ isTerminal: true }, { cwd: "/tmp/x" }, { home: "/tmp/x", lease: { branch: "b" } }, { account: "/Users/real", cap: { mode: "bypassPermissions" } }];
  for (const extra of varied) assert.deepEqual(await vanishedRow.match(unitOf(text), vanished(classes, extra)), plain);
});

test("init and config set ask in the vanished state with the approved text and the action for the client mapping", () => {
  for (const text of ["calmer init", "calmer init --answers file", "calmer config set permissions.merge never", "calmer --cwd /x init", "./calmer init", "node /opt/calmer.mjs init", "./c init", "calmer config set k v && echo done"]) {
    const hit = restoreRow.match(unitOf(text), vanished());
    assert.deepEqual([hit?.decision, hit?.rule, hit?.mapped], ["ask", "vanished-restore", undefined], text);
    assert.equal(hit.action, "write new settings while the old ones are missing");
    assert.equal(hit.reason, "vanished-restore: Calmer's settings vanished: run calmer doctor. If you write new settings now, they replace locks you may have had, for example a merge lock set to Never, with Calmer's built-in defaults. Write new settings anyway?");
  }
});

test("Codex cannot ask, so init and config set are denied with the approved Codex wording", () => {
  for (const text of ["calmer init", "calmer config set k v"]) {
    const hit = restoreRow.match(unitOf(text), vanished({}, { client: "codex" }));
    assert.deepEqual([hit?.decision, hit?.rule, hit?.mapped], ["deny", "vanished-restore", true], text);
    assert.equal(hit.reason, "vanished-restore: Blocked: Calmer's settings vanished: run calmer doctor in a terminal first. Codex cannot ask you here, so Calmer cannot write new settings until then.");
  }
});

test("the other Calmer commands and the near misses of init and config set pass", () => {
  for (const text of ["calmer status", "calmer doctor", "calmer config get permissions.merge", "calmer config guard on", "calmer initialize", "calmer config", "calmer secrets off", "git init", "echo calmer init", "echo hi"]) assert.equal(restoreRow.match(unitOf(text), vanished()), null, text);
});

test("the restore row is silent in every state but the vanished one and reads no classification", () => {
  for (const settingsState of ["configured", "never-configured", undefined]) assert.equal(restoreRow.match(unitOf("calmer init"), { settingsState }), null, String(settingsState));
  assert.equal(restoreRow.match(unitOf("calmer init"), { settingsState: "vanished" }).decision, "ask");
});

test("a unit with no shell call gives no restore question", () => {
  assert.equal(restoreRow.match({ kind: "interpreter-text", call: null }, vanished()), null);
  assert.equal(restoreRow.match({ call: { segments: [{}] } }, vanished()), null);
});

test("every reason fits the reason cap of the launcher on every client", async () => {
  const texts = [];
  for (const client of ["claude", "codex"]) {
    texts.push((await vanishedRow.match(unitOf("gh pr merge 5"), vanished(MERGE_CLASS_CALLS, { client }))).reason, (await vanishedRow.match(unitOf("git commit -m x"), vanished(LOCKED_CALLS, { client }))).reason, restoreRow.match(unitOf("calmer init"), vanished({}, { client })).reason);
  }
  for (const text of texts) assert.ok(text.length <= REASON_MAX, `${text.length} characters: ${text.slice(0, 40)}`);
});
