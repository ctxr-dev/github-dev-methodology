import { test } from "node:test";
import { mutantSuite, swap } from "./lib/mutant-kit.mjs";

const REPO = "github.com/o/r";
const SESSION = "sess-1";
const HOME = "/home/golden/.calmer";
const T0 = Date.parse("2026-12-01T10:00:00.000Z");
const identity = (text) => text;
const keep = (home) => home;

const PERMISSIONS = [{ type: "config", ref: "permissions.merge", from: "ask", to: "scoped" }, { type: "config", ref: "permissions.push", from: "ask", to: "allow" }];
const CLEANUP = [{ type: "path", ref: `${HOME}/worktrees/github.com/o/r/fix/1` }, { type: "path", ref: `${HOME}/worktrees/github.com/o/r/fix/2` }];

async function gateOf(staged) {
  const { buildPreview } = await staged.load("../preview.mjs");
  const { gatePreview } = await staged.load("preview-gate.mjs");
  const make = (kind, touches, extra = {}) => buildPreview({ kind, repo: REPO, session: SESSION, home: HOME, now: T0, mask: identity, resolveHome: keep, touches, extra, ...{} });
  const gate = (preview, limits = {}) => gatePreview({ id: preview.id, readPreview: () => preview, mask: identity, now: T0 + 1000, repo: REPO, session: SESSION, home: HOME, resolveHome: keep, limits });
  const api = { make, gate };
  return (scenario) => scenario(api);
}


const askCase = (name, run) => ({ text: name, call: async (api) => ({ checked: true, ...(await run(api)) }), expect: (result) => result.pass === true });

const cases = {
  C215: [
    askCase("an authority change shows both keys with their old and new values", async ({ make, gate }) => {
      const preview = await make("config-change", PERMISSIONS);
      const result = await gate(preview);
      const shown = result.decision === "ask" && ["permissions.merge: ask → scoped", "permissions.push: ask → allow"].every((part) => result.text.includes(part));
      return { pass: shown && result.authorityChange === true };
    }),
    askCase("a preview whose to was edited after it was written is refused", async ({ make, gate }) => {
      const preview = await make("config-change", PERMISSIONS);
      const edited = structuredClone(preview);
      edited.touches[0].to = "ask";
      const result = await gate(edited);
      return { pass: result.decision === "deny" && result.cause === "digest" };
    }),
    askCase("a preview whose from was edited after it was written is refused", async ({ make, gate }) => {
      const preview = await make("config-change", PERMISSIONS);
      const edited = structuredClone(preview);
      edited.touches[1].from = "never";
      const result = await gate(edited);
      return { pass: result.decision === "deny" && result.cause === "digest" };
    }),
    askCase("a preview whose key was edited after it was written is refused", async ({ make, gate }) => {
      const preview = await make("config-change", PERMISSIONS);
      const edited = structuredClone(preview);
      edited.touches[0].ref = "permissions.commit";
      const result = await gate(edited);
      return { pass: result.decision === "deny" && result.cause === "digest" };
    }),
    askCase("the ask of a cleanup lists each path and each branch", async ({ make, gate }) => {
      const preview = await make("cleanup", CLEANUP, { branches: ["topic-a", "topic-b"] });
      const result = await gate(preview);
      const listed = [...CLEANUP.map((touch) => touch.ref), "topic-a", "topic-b"].every((part) => result.text?.includes(part));
      return { pass: result.decision === "ask" && listed };
    }),
    askCase("a change too long for the limit is denied with the sentence of the command", async ({ make, gate }) => {
      const preview = await make("config-change", PERMISSIONS);
      const result = await gate(preview, { textMax: 20 });
      return { pass: result.decision === "deny" && result.rule === "preview-too-long" && result.reason.includes("--apply " + preview.id) && !result.reason.includes("→") };
    }),
  ],
};

const mutants = [
  { id: "M68", name: "the ask of an authority change shows no values", cases: ["C215"], edits: [swap("preview-question.mjs", ".map(touchSentence)", ".map((touch) => touch.ref)")] },
  { id: "M68", name: "the ask of an authority change shows no keys", cases: ["C215"], edits: [swap("preview-question.mjs", ".map(touchSentence)", '.map((touch) => touch.from + " → " + touch.to)')] },
  { id: "M68", name: "the ask shows only the new value", cases: ["C215"], edits: [swap("preview-question.mjs", ".map(touchSentence)", '.map((touch) => touch.ref + ": " + touch.to)')] },
  { id: "M68", name: "the digest does not cover from and to", cases: ["C215"], edits: [swap("../preview.mjs", "const { id, digest, ...content } = preview;", "const { id, digest, ...full } = preview;\n  const content = { ...full, touches: full.touches.map(({ type, ref }) => ({ type, ref })) };")] },
  { id: "M68", name: "the digest does not cover the touches", cases: ["C215"], edits: [swap("../preview.mjs", "const { id, digest, ...content } = preview;", "const { id, digest, touches, ...content } = preview;")] },
  { id: "M68", name: "the digest is not checked at apply", cases: ["C215"], edits: [swap("../preview.mjs", 'if (previewDigest(preview) !== preview.digest) return refuse("digest", "the preview was edited, so its digest no longer matches");', "")] },
  { id: "M68", name: "the cleanup ask lists no branch", cases: ["C215"], edits: [swap("preview-question.mjs", "...(preview.branches ?? [])];\nconst touchedText", "];\nconst touchedText")] },
  { id: "M68", name: "the shared sentence of a touched setting shows only the new value", cases: ["C215"], edits: [swap("../preview.mjs", "`${touch.ref}: ${touch.from} → ${touch.to}`", "`${touch.ref}: ${touch.to}`")] },
];

mutantSuite({ test, label: "preview gate", cases, mutants, decider: gateOf });
