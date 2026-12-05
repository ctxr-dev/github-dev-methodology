import { randomBytes } from "node:crypto";
import { SANDBOX_REPO } from "../../tests/helpers/live-guard.mjs";
import { archivedName } from "../../plugins/calmer/skills/calmer/scripts/providers/github/labels.mjs";

export const SANDBOX_SLUG = SANDBOX_REPO;
export const SANDBOX_IDENTITY = Object.freeze({ host: "github.com", owner: "ctxr-dev", repo: "calmer-e2e-sandbox" });
const RUN_ID = /e2e-\d{14}-[0-9a-f]{4}/;

const stamp = (now) => now.toISOString().replace(/\D/g, "").slice(0, 14);

export const newRunId = (now = new Date(), suffix = () => randomBytes(2).toString("hex")) => `e2e-${stamp(now)}-${suffix()}`;

export const carriesRunTag = (text) => RUN_ID.test(String(text));

export function namesOf(runId) {
  const label = `priority:${runId}`;
  return Object.freeze({
    runId,
    planId: runId,
    baseBranch: `${runId}/base`,
    headBranch: `${runId}/head`,
    queueBranch: `${runId}/queue`,
    file: `e2e/${runId}.md`,
    label,
    archivedLabel: archivedName(label),
    marker: `<!-- e2e-run:${runId} -->`,
    title: (kind) => `[${runId}] ${kind}`,
  });
}
