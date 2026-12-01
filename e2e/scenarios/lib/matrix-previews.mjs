import { join } from "node:path";
import { loadSeams } from "./seams.mjs";

const [scripts, home, repo, session] = process.argv.slice(2);
const { load, masker } = await loadSeams(scripts);
const { buildPreview, writePreview } = await load("core/preview.mjs");
const { createFsAtomic, loadSinks } = await load("core/fs-atomic.mjs");
const { UPSTREAM_ID } = await load("core/contribute/record.mjs");
const atomic = createFsAtomic({ sinks: loadSinks(join(scripts, "..", "assets", "sinks")), masker });

const SEND = { mode: "issue", branch: null, baseTip: null, headSha: null, forkLogin: null, forkExists: false, draft: false, shas: [], messages: [], diff: "", paths: [], title: "Fix a typo", body: "One word.", commits: ["abc1234 fix a typo"], diffStat: "1 file changed", redaction: { masked: 0 }, writes: ["push calmer-fix/x"] };
const ROUND = { repo, pull: 7, headSha: "a".repeat(40), threads: [{ id: "T1", state: "unresolved" }], replies: ["Fixed in abc1234", "Not changed: the line is correct"], reviewers: ["reviewer[bot]"], failedRuns: ["101"], steps: ["reply T1", "resolve T2", "re-request reviewer[bot]"] };
const SPECS = {
  "pr-round": { repo, touches: [{ type: "remote", ref: "reply to thread T1" }], extra: ROUND },
  "contribute-send": { repo: UPSTREAM_ID, touches: [{ type: "remote", ref: "push calmer-fix/x" }], extra: SEND },
  cleanup: { repo, touches: [{ type: "path", ref: join(home, "worktrees", "github.com", "acme", "widgets", "fix", "1") }], extra: { branches: ["fix/1"] } },
  "config-change": { repo, touches: [{ type: "config", ref: "permissions.merge", from: "ask", to: "scoped" }], extra: {} },
};

const ids = {};
for (const [kind, spec] of Object.entries(SPECS)) {
  const preview = await buildPreview({ kind, repo: spec.repo, session, home, mask: (text) => masker.mask(text), touches: spec.touches, extra: spec.extra });
  await writePreview({ atomic, home, preview });
  ids[kind] = preview.id;
}
process.stdout.write(`${JSON.stringify(ids)}\n`);
