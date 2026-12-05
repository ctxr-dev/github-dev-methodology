import { createReadStream } from "node:fs";
import { BODY_CAP } from "../acceptance/parse.mjs";
import { decideStart, scoreReadiness } from "../acceptance/readiness.mjs";

const ISSUE_NUMBER = /^[1-9]\d*$/;
const GO = Object.freeze({});

async function briefPrefix(path) {
  const chunks = [];
  for await (const chunk of createReadStream(path, { start: 0, end: BODY_CAP })) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

async function subjectOf(kit, key, briefFile) {
  if (briefFile !== null) return { result: scoreReadiness({ body: await briefPrefix(briefFile) }), brief: true };
  if (!ISSUE_NUMBER.test(key) || typeof kit.issues?.get !== "function") return null;
  const issue = await kit.issues.get(Number(key));
  if (issue === null || issue === undefined || issue.kind === "epic") return null;
  return { result: scoreReadiness({ body: issue.body, title: issue.title, labels: issue.labels, kind: issue.kind }), brief: false };
}

export async function startReadiness(kit, key, { confirm = false, briefFile = null } = {}) {
  const mode = kit.config?.("readiness.mode") ?? "warn";
  if (mode === "warn" && briefFile !== null) return GO;
  const subject = await subjectOf(kit, key, briefFile);
  if (subject === null) return GO;
  const { decision, lines } = decideStart({ mode, result: subject.result });
  if (decision === "refuse") return { refused: lines };
  if (decision === "ask" && !confirm) return { asks: [...lines, `if the user says only warn, run calmer work ${key} --confirm`] };
  if (subject.result.ready || subject.brief) return GO;
  return { lines: decideStart({ mode: "warn", result: subject.result }).lines };
}
