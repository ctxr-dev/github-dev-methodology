import { decideStart, scoreReadiness } from "../acceptance/readiness.mjs";

const ISSUE_NUMBER = /^[1-9]\d*$/;
const GO = Object.freeze({});

export async function startReadiness(kit, key, { confirm = false } = {}) {
  const mode = kit.config?.("readiness.mode") ?? "warn";
  if (mode === "warn" || !ISSUE_NUMBER.test(key) || typeof kit.issues?.get !== "function") return GO;
  const issue = await kit.issues.get(Number(key));
  if (issue === null || issue === undefined || issue.kind === "epic") return GO;
  const { decision, lines } = decideStart({ mode, result: scoreReadiness({ body: issue.body, title: issue.title, labels: issue.labels, kind: issue.kind }) });
  if (decision === "refuse") return { refused: lines };
  if (decision === "ask" && !confirm) return { asks: [...lines, `if the user says only warn, run calmer work ${key} --confirm`] };
  return GO;
}
