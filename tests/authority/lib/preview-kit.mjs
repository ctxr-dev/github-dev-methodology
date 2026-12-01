import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { buildPreview } from "../../../plugins/calmer/skills/calmer/scripts/core/preview.mjs";
import { gatePreview } from "../../../plugins/calmer/skills/calmer/scripts/core/authority/preview-gate.mjs";

export const T0 = Date.parse("2026-12-01T10:00:00.000Z");
export const PREVIEW_REPO = "github.com/o/r";
export const PREVIEW_SESSION = "sess-1";
export const PREVIEW_HOME = "/home/golden/.calmer";

const identity = (text) => text;
const keep = (home) => home;

export const ROUND = Object.freeze({ repo: PREVIEW_REPO, pull: 7, headSha: "a".repeat(40), threads: [{ id: "T1", state: "unresolved" }], replies: ["Fixed in abc1234", "Not changed: the line is correct"], reviewers: ["reviewer[bot]"], failedRuns: ["101"], steps: ["reply T1", "resolve T2", "re-request reviewer[bot]"] });
export const SEND_STORED_FIELDS = Object.freeze({ mode: "issue", branch: null, baseTip: null, headSha: null, forkLogin: null, forkExists: false, draft: false, shas: [], messages: [], diff: "", paths: [] });

const SPECS = {
  "pr-round": { touches: [{ type: "remote", ref: "reply to thread T1" }], extra: ROUND },
  "contribute-send": { touches: [{ type: "remote", ref: "push calmer-fix/x" }], extra: { ...SEND_STORED_FIELDS, title: "Fix a typo", body: "One word.", commits: ["abc1234 fix a typo"], diffStat: "1 file changed", redaction: { masked: 0 }, writes: ["push calmer-fix/x"] } },
  cleanup: { touches: [{ type: "path", ref: `${PREVIEW_HOME}/worktrees/github.com/o/r/fix/1` }], extra: { branches: ["fix/1"] } },
  "config-change": { touches: [{ type: "config", ref: "permissions.merge", from: "ask", to: "scoped" }], extra: {} },
};

const COMMANDS = {
  "pr-round": (id) => `calmer pr round 7 --apply ${id}`,
  "contribute-send": (id) => `calmer contribute send --apply ${id}`,
  cleanup: (id) => `calmer cleanup --apply ${id}`,
  "config-change": (id) => `calmer config set permissions.merge scoped --apply ${id}`,
};

export const applyCall = (kind, id) => COMMANDS[kind](id);

export const makePreview = (kind, patch = {}, overrides = {}) => buildPreview({ kind, repo: PREVIEW_REPO, session: PREVIEW_SESSION, home: PREVIEW_HOME, now: T0, mask: identity, resolveHome: keep, touches: SPECS[kind].touches, extra: { ...SPECS[kind].extra, ...patch }, ...overrides });

export const gateOf = (preview, extra = {}, limits = {}) => (id) => gatePreview({ id, readPreview: () => preview, mask: identity, now: T0 + 1000, repo: PREVIEW_REPO, session: PREVIEW_SESSION, home: PREVIEW_HOME, resolveHome: keep, limits, ...extra });

export const PREVIEWS = Object.fromEntries(await Promise.all(Object.keys(SPECS).map(async (kind) => [kind, await makePreview(kind)])));
export const roundPreview = PREVIEWS["pr-round"];

const BY_ID = new Map(Object.values(PREVIEWS).map((preview) => [preview.id, preview]));

export const previewGate = (id) => gateOf(BY_ID.get(id) ?? null)(id);

export const fillIds = (call) => call.replace(/\{id(?::([a-z-]+))?\}/g, (_, kind) => PREVIEWS[kind ?? "pr-round"].id);

export function fileAtomic() {
  return {
    async writeKind(kind, path, value) {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, JSON.stringify(value));
      return { path };
    },
    readKind(kind, path) {
      try {
        return { status: "ok", value: JSON.parse(readFileSync(path, "utf8")) };
      } catch {
        return { status: "missing" };
      }
    },
    removeKind(kind, path) {
      rmSync(path, { force: true });
    },
  };
}
