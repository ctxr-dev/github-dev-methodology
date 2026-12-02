import assert from "node:assert/strict";
import { test } from "node:test";
import { buildPreview } from "../../plugins/calmer/skills/calmer/scripts/core/preview.mjs";
import { GATE_REASON } from "../../plugins/calmer/skills/calmer/scripts/core/authority/preview-gate.mjs";
import { rows } from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-lock.mjs";
import { contextOf, decisionOf, findingsOf, withPermissions } from "./lib/decide-kit.mjs";
import { PREVIEW_HOME, PREVIEW_REPO, PREVIEW_SESSION, T0, gateOf } from "./lib/preview-kit.mjs";

const FROM = "github.com/acme/widgets";
const TO = "github.com/acme/calmer";
const KEYS = ["active", "permissions.merge"];
const identity = (text) => text;
const keep = (home) => home;
const MOVE_TOUCHES = [{ type: "path", ref: `${PREVIEW_HOME}/repos/${FROM}/config.json` }];
const applyCommand = (id) => `calmer config move ${FROM} ${TO} --apply ${id}`;

const moveOf = (extra = { from: FROM, to: TO, keys: KEYS }) => buildPreview({ kind: "config-move", touches: MOVE_TOUCHES, extra, repo: PREVIEW_REPO, session: PREVIEW_SESSION, home: PREVIEW_HOME, now: T0, mask: identity, resolveHome: keep });

async function judge(context = {}, stored = null) {
  const preview = stored ?? (await moveOf());
  const found = await findingsOf(rows, applyCommand(preview.id), contextOf({ permissions: withPermissions("scoped"), previewGate: gateOf(preview), ...context }));
  return { found, preview };
}

test("the apply of a move asks on Claude and OMP and the question names both repositories and every setting that the old one loses", async () => {
  const { found, preview } = await judge();
  assert.equal(decisionOf(found), "ask");
  assert.match(found[0].reason, new RegExp(`^Move the settings of ${FROM} to ${TO}\\? ${FROM} keeps none of them: active, permissions\\.merge\\. Preview ${preview.id}, fingerprint [0-9a-f]{8}\\.$`));
  assert.equal(decisionOf((await judge({ client: "omp", cap: { hasUI: true } }, preview)).found), "ask");
  assert.equal(decisionOf((await judge({ client: "omp", cap: { hasUI: false } }, preview)).found), "deny");
});

test("the apply of a move on Codex is a deny that names the config move command of this preview", async () => {
  const { found, preview } = await judge({ client: "codex" });
  assert.equal(decisionOf(found), "deny");
  assert.ok(found[0].reason.includes("Codex cannot show a question here"), found[0].reason);
  assert.ok(found[0].reason.includes(`Run \`${applyCommand(preview.id)}\` yourself in a terminal`), found[0].reason);
});

test("the apply of a move is a deny when the client runs without questions, and asks even when no lock is set", async () => {
  const { found, preview } = await judge({ cap: { mode: "bypassPermissions" } });
  assert.equal(decisionOf(found), "deny");
  assert.equal(decisionOf((await judge({ setUp: false, permissions: {} }, preview)).found), "ask");
});

test("a move that is too long for one question is a deny that names the config move command of this preview", async () => {
  const preview = await moveOf();
  const gate = await gateOf(preview, {}, { textMax: 60 })(preview.id);
  assert.equal(gate.decision, "deny");
  assert.equal(gate.rule, "preview-too-long");
  assert.ok(gate.reason.includes(`\`${applyCommand(preview.id)}\``), gate.reason);
});

test("a stored move without both names or without a list of settings is refused and shows no question", async () => {
  for (const extra of [{}, { from: FROM, to: TO }, { from: FROM, keys: KEYS }, { to: TO, keys: KEYS }, { from: FROM, to: TO, keys: [] }, { from: FROM, to: TO, keys: [7] }, { from: 3, to: TO, keys: KEYS }]) {
    const preview = await moveOf(extra);
    const gate = await gateOf(preview)(preview.id);
    assert.equal(gate.decision, "deny", JSON.stringify(extra));
    assert.equal(gate.reason, GATE_REASON, JSON.stringify(extra));
    assert.equal(gate.cause, "unshown", JSON.stringify(extra));
  }
});

test("a move whose names or settings were edited after it was written is refused", async () => {
  const preview = await moveOf();
  for (const patch of [{ from: "github.com/acme/other" }, { to: "github.com/acme/decoy" }, { keys: ["active"] }]) {
    const edited = { ...structuredClone(preview), ...patch };
    const gate = await gateOf(edited)(edited.id);
    assert.equal(gate.decision, "deny", JSON.stringify(patch));
    assert.equal(gate.cause, "digest", JSON.stringify(patch));
  }
});

test("the plain config move that only writes a preview is not judged by an apply row", async () => {
  const found = await findingsOf(rows, `calmer config move ${FROM} ${TO}`, contextOf({ permissions: withPermissions("scoped") }));
  assert.equal(decisionOf(found), "allow");
});
