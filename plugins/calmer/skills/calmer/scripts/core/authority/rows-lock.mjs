import { applyRow } from "./apply-gate.mjs";
import { genericAskRows } from "./generic-asks.mjs";
import { lockHits } from "./lock-classify.mjs";
import { judgeHits } from "./lock-judge.mjs";
import { PR_STEPS } from "./lock-reasons.mjs";

const lockRow = (id, actions) => ({
  id,
  match: (unit, context) => judgeHits(lockHits(unit, context).filter((hit) => actions.includes(hit.action)), context),
});

export const rows = [
  lockRow("lock-commit", ["commit"]),
  lockRow("lock-push", ["push", "update-branch"]),
  lockRow("lock-merge", ["merge"]),
  lockRow("lock-auto-merge", ["auto-merge"]),
  lockRow("lock-pr", PR_STEPS.filter((step) => step !== "update-branch")),
  applyRow,
  ...genericAskRows,
];
