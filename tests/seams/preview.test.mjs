import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { createFsAtomic, loadSinks } from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import {
  BASE_KEYS, PREVIEW_TTL_MS, askSentence, buildPreview, checkPreview, isAuthorityChange, previewDigest, readStoredPreview, touchSentence, verifyApply, writePreview,
} from "../../plugins/calmer/skills/calmer/scripts/core/preview.mjs";
import { buildQuestion } from "../../plugins/calmer/skills/calmer/scripts/core/authority/preview-question.mjs";
import { MASKED, SEED, seededMasker } from "./lib/masker.mjs";
import { REPO_ROOT, SKILL_DIR, tmpDir } from "./lib/tmp.mjs";

const T0 = Date.parse("2026-12-01T10:00:00.000Z");
const fixture = (name) => JSON.parse(readFileSync(join(REPO_ROOT, "tests/fixtures/contracts", name), "utf8"));
const config = (ref, from, to) => ({ type: "config", ref, from, to });

async function made(t, overrides = {}) {
  const home = tmpDir(t, "home-");
  const masker = seededMasker();
  const preview = await buildPreview({ kind: "config-change", touches: [config("permissions.merge", "ask", "scoped")], repo: "github.com/o/r", session: "s1", home, now: T0, mask: (text) => masker.mask(text), ...overrides });
  return { home, preview, masker };
}

const apply = (preview, home, overrides = {}) => verifyApply({ preview, id: preview.id, now: T0 + 60000, repo: "github.com/o/r", session: "s1", home, ...overrides });

test("a preview has the frozen shape, a 16-digit id from its digest and a 30-minute life", async (t) => {
  const { preview } = await made(t);
  assert.deepEqual(Object.keys(preview), ["v", "id", "kind", "digest", "touches", "created_at", "expires_at", "bound"]);
  assert.equal(preview.v, 2);
  assert.equal(preview.id, preview.digest.slice(0, 16));
  assert.equal(Date.parse(preview.expires_at) - Date.parse(preview.created_at), PREVIEW_TTL_MS);
  assert.deepEqual(checkPreview(preview), []);
  assert.deepEqual(Object.keys(preview.bound), ["repo", "session", "home"]);
});

test("a preview created at 10:00 is refused as expired at 10:31 and accepted before", async (t) => {
  const { preview, home } = await made(t);
  assert.equal(apply(preview, home, { now: T0 + 29 * 60000 }).ok, true);
  const late = apply(preview, home, { now: T0 + 31 * 60000 });
  assert.deepEqual([late.ok, late.reason], [false, "expired"]);
});

test("bound.home is an input of the digest and a preview copied into another home does not apply", async (t) => {
  const { preview, home } = await made(t);
  const edited = { ...preview, bound: { ...preview.bound, home: "/elsewhere" } };
  assert.notEqual(previewDigest(edited), preview.digest);
  assert.equal(apply(edited, home).reason, "digest");
  const other = tmpDir(t, "home-");
  assert.equal(apply(preview, other).reason, "home");
});

test("an edited from, to or touches entry changes the digest and the apply is refused", async (t) => {
  const { preview, home } = await made(t);
  const edits = [
    { ...preview, touches: [config("permissions.merge", "ask", "autonomous")] },
    { ...preview, touches: [config("permissions.merge", "never", "scoped")] },
    { ...preview, touches: [...preview.touches, { type: "path", ref: "/etc" }] },
  ];
  for (const edit of edits) {
    assert.notEqual(previewDigest(edit), preview.digest);
    assert.equal(apply(edit, home).reason, "digest");
  }
  assert.equal(apply({ ...preview, touches: "x" }, home).reason, "malformed");
});

test("another id, repository or session is refused and a null session lowers only the binding", async (t) => {
  const { preview, home } = await made(t);
  assert.equal(verifyApply({ preview, id: "0".repeat(16), repo: "github.com/o/r", session: "s1", home, now: T0 }).reason, "id");
  assert.equal(apply(preview, home, { repo: "github.com/o/other" }).reason, "repo");
  assert.equal(apply(preview, home, { session: "s2" }).reason, "session");
  const { preview: loose, home: looseHome } = await made(t, { session: null });
  assert.equal(loose.bound.session, null);
  assert.deepEqual(apply(loose, looseHome, { session: "anything" }), { ok: true, bindingOff: true });
  assert.equal(apply(loose, looseHome, { repo: "github.com/o/other" }).reason, "repo");
});

test("a caller that names the kind it applies is refused a preview of another kind", async (t) => {
  const { preview, home } = await made(t);
  assert.deepEqual(apply(preview, home, { kind: "config-change" }), { ok: true, bindingOff: false });
  const refused = apply(preview, home, { kind: "cleanup" });
  assert.equal(refused.ok, false);
  assert.equal(refused.reason, "kind");
  assert.equal(refused.message, "calmer: the preview is refused (kind): it is a config-change preview, not a cleanup preview");
  assert.equal(apply(preview, home).ok, true);
});

test("the hook reads previews from its own home only", async (t) => {
  const sinks = loadSinks(join(SKILL_DIR, "assets/sinks"));
  const { preview, home, masker } = await made(t);
  const atomic = createFsAtomic({ sinks, masker });
  await writePreview({ atomic, home, preview });
  assert.equal(statSync(join(home, "previews", `${preview.id}.json`)).mode & 0o777, 0o600);
  assert.deepEqual(readStoredPreview({ atomic, home, id: preview.id }), preview);
  const otherHome = tmpDir(t, "home-");
  assert.equal(readStoredPreview({ atomic, home: otherHome, id: preview.id }), null);
});

test("an authority change is a permissions or active config entry and a reply is not one", async (t) => {
  const { preview } = await made(t);
  assert.equal(isAuthorityChange(preview), true);
  const golden = fixture("preview-pr-round.json");
  const goldenExtra = Object.fromEntries(Object.entries(golden).filter(([key]) => !BASE_KEYS.includes(key)));
  const reply = await buildPreview({ kind: golden.kind, touches: golden.touches, extra: goldenExtra, repo: "r", home: tmpDir(t), now: T0, mask: (x) => x });
  assert.equal(isAuthorityChange(reply), false);
  const active = await buildPreview({ kind: "config-change", touches: [config("active", "alpha", "beta")], repo: "r", home: tmpDir(t), now: T0, mask: (x) => x });
  assert.equal(isAuthorityChange(active), true);
});

test("the ask sentence names each touched key and every path and branch a cleanup removes", () => {
  assert.equal(askSentence(fixture("preview-config.json")), "permissions.merge: ask → scoped");
  assert.equal(askSentence(fixture("preview-cleanup.json")), "remove /home/golden/.calmer/worktrees/github.com/o/r/fix/1; delete branch fix/1");
  assert.equal(askSentence(fixture("preview-pr-round.json")), "");
});

test("one function words a config touch, and the ask sentence and the hook question both use it", () => {
  const golden = fixture("preview-config.json");
  const sentences = golden.touches.filter((touch) => touch.type === "config").map(touchSentence);
  assert.deepEqual(sentences, ["permissions.merge: ask → scoped"]);
  assert.equal(askSentence(golden), sentences.join("; "));
  assert.ok(buildQuestion(golden).text.includes(sentences.join("; ")));
});

test("a new pr-round preview for the same pull request deletes the older one, and a moved head changes the digest", async (t) => {
  const sinks = loadSinks(join(SKILL_DIR, "assets/sinks"));
  const home = tmpDir(t, "home-");
  const masker = seededMasker();
  const atomic = createFsAtomic({ sinks, masker });
  const round = (headSha, pull = 7) => buildPreview({
    kind: "pr-round", touches: [{ type: "remote", ref: "reply" }], repo: "github.com/o/r", home, now: T0, mask: (x) => x,
    extra: { repo: "github.com/o/r", pull, headSha, threads: [], replies: ["ok"], reviewers: [], failedRuns: [], steps: ["reply"] },
  });
  const first = await round("a".repeat(40));
  const second = await round("b".repeat(40));
  const otherPull = await round("a".repeat(40), 8);
  assert.notEqual(first.digest, second.digest);
  for (const preview of [first, otherPull]) await writePreview({ atomic, home, preview });
  await writePreview({ atomic, home, preview: second });
  assert.equal(existsSync(join(home, "previews", `${first.id}.json`)), false);
  assert.equal(existsSync(join(home, "previews", `${second.id}.json`)), true);
  assert.equal(existsSync(join(home, "previews", `${otherPull.id}.json`)), true);
});

test("free text is masked before the digest so a stored preview still verifies", async (t) => {
  const sinks = loadSinks(join(SKILL_DIR, "assets/sinks"));
  const { preview, home, masker } = await made(t, { touches: [config("note", `old ${SEED}`, "new")] });
  assert.equal(preview.touches[0].from, `old ${MASKED}`);
  const atomic = createFsAtomic({ sinks, masker });
  await writePreview({ atomic, home, preview });
  const stored = readStoredPreview({ atomic, home, id: preview.id });
  assert.deepEqual(stored, preview);
  assert.equal(apply(stored, home).ok, true);
});

test("the golden previews validate, including the pr-round and contribute-send kinds", () => {
  for (const name of ["preview-config.json", "preview-pr-round.json", "preview-contribute-send.json", "preview-cleanup.json"]) {
    const preview = fixture(name);
    assert.deepEqual(checkPreview(preview), [], name);
    assert.equal(previewDigest(preview), preview.digest, name);
  }
  const send = fixture("preview-contribute-send.json");
  const SEND_FIELDS = ["title", "body", "commits", "diffStat", "redaction", "writes", "mode", "branch", "baseTip", "headSha", "forkLogin", "forkExists", "draft", "shas", "messages", "diff", "paths"];
  for (const field of SEND_FIELDS) {
    assert.ok(field in send, field);
    const { [field]: dropped, ...lacking } = send;
    assert.match(checkPreview(lacking).join("\n"), new RegExp("kind contribute-send needs the field " + field), field);
  }
});

test("an extra field cannot redefine a base key", async (t) => {
  await assert.rejects(() => buildPreview({ kind: "x", touches: [], extra: { digest: "no" }, repo: "r", home: tmpDir(t), mask: (x) => x }), /cannot redefine digest/);
});
