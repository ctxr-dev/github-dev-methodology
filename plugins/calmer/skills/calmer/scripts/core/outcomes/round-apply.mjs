import { createHash } from "node:crypto";
import { identityOf } from "../reviewers/identity.mjs";
import { splitStep, undoOf } from "./round-facts.mjs";

export const textDigest = (text) => createHash("sha256").update(text.normalize("NFC")).digest("hex");

export function doneSteps(steps, { snapshot, runs, login, texts = new Map() }) {
  const done = new Set();
  const pushed = Date.parse(snapshot.headPushedAt);
  for (const step of steps) {
    const [verb, target] = splitStep(step);
    const thread = snapshot.threads.find((item) => item.id === target);
    const sent = {
      reply: () => login !== null && thread?.lastAuthor?.login === login && texts.has(target) && thread.lastDigest === textDigest(texts.get(target)),
      resolve: () => thread?.resolved === true,
      "re-request": () => snapshot.requested.some((entry) => identityOf(entry.who.kind, entry.who.login) === identityOf(entry.who.kind, target) && Date.parse(entry.at) >= pushed),
      "re-run": () => runs.some((run) => String(run.runId) === target && run.attempt > 1),
    }[verb];
    if (sent !== undefined && sent()) done.add(step);
  }
  return done;
}

export const NORMAL_FORM_DRIFT = "a reply text has another normal form on this Node";
const NORMAL_FORM_REFUSAL = NORMAL_FORM_DRIFT + " than at the preview";

export function driftRefusal(problems) {
  const changed = problems.filter((problem) => problem !== NORMAL_FORM_DRIFT);
  const reasons = [];
  if (changed.length > 0) reasons.push("the pull request changed since the preview (" + changed.join("; ") + ")");
  if (changed.length < problems.length) reasons.push(NORMAL_FORM_REFUSAL);
  const message = changed.length > 0 ? "the pull request changed since the preview" : NORMAL_FORM_REFUSAL;
  return { head: "calmer: " + reasons.join(", and ") + ", so nothing was sent. This is the new preview:", message };
}

export function drift({ preview, fresh, done }) {
  const problems = [];
  if (fresh.headSha !== preview.headSha) problems.push("the branch has a new commit");
  if (JSON.stringify(fresh.replies) !== JSON.stringify(preview.replies)) problems.push(NORMAL_FORM_DRIFT);
  const touched = new Set([...done].map((step) => splitStep(step)[1]));
  const before = new Map(preview.threads.map((thread) => [thread.id, thread]));
  for (const thread of fresh.threads) {
    const known = before.get(thread.id);
    if (known === undefined) problems.push("thread " + thread.id + " is new");
    else if (!touched.has(thread.id) && JSON.stringify(known) !== JSON.stringify(thread)) problems.push("thread " + thread.id + " changed");
  }
  for (const id of before.keys()) if (!fresh.threads.some((thread) => thread.id === id)) problems.push("thread " + id + " is gone");
  for (const step of fresh.steps) if (!preview.steps.includes(step)) problems.push("a new step: " + step);
  for (const step of preview.steps) if (!fresh.steps.includes(step) && !done.has(step)) problems.push("a step no longer applies: " + step);
  return problems;
}

function bucketsOf(login, plan) {
  return { userLogins: plan.userLogins.filter((name) => name === login), botLogins: plan.botLogins.filter((name) => name === login), teamSlugs: plan.teamSlugs.filter((name) => name === login) };
}

async function perform(step, { changeHost, ref, texts, plan }) {
  const [verb, target] = splitStep(step);
  if (verb === "reply") return changeHost.reply(ref, target, texts.get(target));
  if (verb === "resolve") return changeHost.resolveThread(ref, target);
  if (verb === "re-request") return changeHost.requestReviews(ref, bucketsOf(target, plan));
  return changeHost.rerunChecks(ref, [Number(target)]);
}

export async function sendSteps({ preview, done, env, plan, texts }) {
  const lines = [];
  for (const step of preview.steps) {
    if (done.has(step)) {
      lines.push("already sent " + step);
      continue;
    }
    try {
      const result = await perform(step, { changeHost: env.changeHost, ref: env.ref, texts, plan });
      if (result?.ok === false || result?.unavailable === true) throw new Error(result.reason ?? "the host refused it");
    } catch (error) {
      lines.push("failed " + step + ": " + error.message, "the steps after it were not sent: run the same command again to carry on");
      return { ok: false, lines };
    }
    lines.push("sent " + step + " (" + undoOf(step) + ")");
  }
  return { ok: true, lines };
}
