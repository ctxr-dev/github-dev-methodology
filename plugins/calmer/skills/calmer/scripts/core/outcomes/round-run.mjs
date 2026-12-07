import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { NEEDS_YOU } from "../config/cmd-guard.mjs";
import { privateStringsReason } from "../contribute/private-strings.mjs";
import { EXIT, currentMasker } from "../output.mjs";
import { buildPreview, readStoredPreview, verifyApply, writePreview } from "../preview.mjs";
import { withLoggedOverrides } from "./override.mjs";
import { composeReply } from "./reply.mjs";
import { doneSteps, drift, sendSteps } from "./round-apply.mjs";
import { previewLines, roundFacts, touchOf } from "./round-facts.mjs";

export const MAX_REPLIES = 200;
export const CONFIRM = "Send this review round? Type y to send it, or anything else to send nothing:";

const fail = (...lines) => ({ exit: EXIT.error, lines, errors: lines.map((message) => ({ message })) });

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

function privateProblems(env, composed) {
  if (env.replyCheck === null || env.replyCheck === undefined) return [];
  try {
    return composed.flatMap(({ thread, text }) => {
      const result = env.replyCheck(text);
      return result.ok ? [] : ["Thread " + thread + ": " + privateStringsReason(result)];
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("calmer: ")) return [error.message];
    throw error;
  }
}

export const refOf = (kit, pull) => ({ id: kit.repository.id + "#" + pull, ...kit.repository.identity, number: pull });

const policyOf = ({ kit, policy, ref }) => withLoggedOverrides(policy, { atomic: kit.atomic, home: kit.home, pr: ref.id });

async function readState(env) {
  const snapshot = await env.changeHost.snapshot(env.ref);
  return { snapshot, runs: (await env.changeHost.checks(env.ref)) ?? [] };
}

async function portsOf(env, head) {
  const { kit } = env;
  const prUrl = await env.changeHost.refUrl({ kind: "pr", number: env.pull });
  return {
    refUrl: (spec) => env.changeHost.refUrl(spec),
    repoUrl: prUrl.split("/").slice(0, -2).join("/"),
    isAncestor: async (sha) => kit.git.ok(kit.repository.root, ["merge-base", "--is-ancestor", sha, head]),
    fileExists: async (path) => kit.git.ok(kit.repository.root, ["cat-file", "-e", head + ":" + path]),
  };
}

function readReplies(path) {
  let bytes;
  let list;
  try {
    bytes = readFileSync(path);
    list = JSON.parse(bytes.toString("utf8"));
  } catch (error) {
    return { problems: ["calmer: the replies file cannot be read as JSON: " + error.message] };
  }
  if (!Array.isArray(list) || list.length > MAX_REPLIES) return { problems: ["calmer: the replies file must be a list of at most " + MAX_REPLIES + " replies"] };
  const seen = new Set();
  const problems = [];
  for (const [index, entry] of list.entries()) {
    if (Object.keys(entry ?? {}).sort().join(",") !== "kind,line,thread") problems.push("Reply " + (index + 1) + " must be {thread, kind, line}.");
    else if (seen.has(entry.thread)) problems.push("Thread " + entry.thread + ": it has two replies.");
    else seen.add(entry.thread);
  }
  return { list, problems, file: { path: resolve(path), sha256: sha256(bytes) } };
}

async function writeRound(env, { snapshot, runs, composed, repliesFile = null }) {
  const { kit } = env;
  const { facts } = roundFacts({ snapshot, repo: kit.repository.id, pull: env.pull, composed, runs, reviewers: env.reviewers, policy: policyOf(env), now: kit.now(), resolvePersonThreads: env.resolvePersonThreads });
  const masker = kit.masker ?? currentMasker();
  const preview = await buildPreview({ kind: "pr-round", touches: facts.steps.map(touchOf), extra: { ...facts, repliesFile }, repo: kit.repository.id, session: kit.holder.holder, home: kit.home, now: kit.now(), mask: (text) => masker.mask(text) });
  await writePreview({ atomic: kit.atomic, home: kit.home, preview });
  return preview;
}

const shown = (preview) => ({ exit: EXIT.ok, lines: previewLines(preview), data: { previewId: preview.id, steps: preview.steps } });

export async function previewRound(env, repliesPath) {
  const { snapshot, runs } = await readState(env);
  const entries = repliesPath === undefined ? { list: [], problems: [] } : readReplies(repliesPath);
  if (entries.problems.length > 0) return fail(...entries.problems);
  const ports = await portsOf(env, snapshot.headSha);
  const composed = [];
  const problems = [];
  for (const entry of entries.list) {
    const thread = snapshot.threads.find((item) => item.id === entry.thread);
    if (thread === undefined) {
      problems.push("Thread " + entry.thread + ": this pull request has no such thread.");
      continue;
    }
    const made = await composeReply({ entry, thread, head: snapshot.headSha, ports, assertSendable: env.assertSendable });
    if (made.ok) composed.push({ thread: entry.thread, kind: entry.kind, text: made.text });
    else problems.push(...made.problems);
  }
  problems.push(...privateProblems(env, composed));
  if (problems.length > 0) return fail(...problems);
  return shown(await writeRound(env, { snapshot, runs, composed, repliesFile: entries.file ?? null }));
}

const composedFrom = (preview) => preview.steps.filter((step) => step.startsWith("reply ")).map((step, index) => ({ thread: step.slice(6), text: preview.replies[index], kind: preview.replies[index].startsWith("Fixed in ") ? "fixed" : "not_changed" }));

async function confirmed(env, preview) {
  for (const line of previewLines(preview)) await env.output.line(line);
  return /^y(es)?$/i.test(String((await env.prompt(CONFIRM)) ?? "").trim());
}

function repliesFileDigest(path) {
  try {
    return sha256(readFileSync(path));
  } catch {
    return null;
  }
}

async function editedRepliesFile(env, preview) {
  const stored = preview.repliesFile ?? null;
  if (stored === null) return null;
  const now = repliesFileDigest(stored.path);
  if (now === null) return fail("calmer: the replies file " + stored.path + " cannot be read now, so nothing was sent: restore it or run calmer pr round " + env.pull + " again");
  if (now === stored.sha256) return null;
  const renewed = await previewRound(env, stored.path);
  const head = "calmer: the replies file changed since the preview, so nothing was sent. This is the new preview:";
  return { exit: EXIT.error, lines: [head, ...renewed.lines], errors: [{ message: "the replies file changed since the preview" }], data: renewed.data };
}

export async function applyRound(env, id) {
  const { kit } = env;
  if (env.isTerminal && (kit.exec.clientAncestor?.() ?? null) !== null) return fail(NEEDS_YOU);
  const preview = readStoredPreview({ atomic: kit.atomic, home: kit.home, id });
  if (preview === null) return fail("calmer: there is no preview " + id + ": run calmer pr round " + env.pull + " first");
  const verdict = verifyApply({ preview, id, now: kit.now(), repo: kit.repository.id, session: kit.holder.holder, home: kit.home });
  if (!verdict.ok) return { exit: EXIT.error, lines: [verdict.message, ...previewLines(preview)], errors: [{ message: verdict.message }] };
  if (preview.pull !== env.pull) return fail("calmer: preview " + id + " is for pull request " + preview.pull + ", not " + env.pull);
  const edited = await editedRepliesFile(env, preview);
  if (edited !== null) return edited;
  const state = await readState(env);
  const composed = composedFrom(preview).map((item) => ({ ...item, text: item.text.normalize("NFC") }));
  const stopped = privateProblems(env, composed);
  if (stopped.length > 0) return fail(...stopped);
  const texts = new Map(composed.map((item) => [item.thread, item.text]));
  const login = env.login ?? state.snapshot.author?.login ?? null;
  const done = doneSteps(preview.steps, { ...state, login, texts });
  const fresh = roundFacts({ snapshot: state.snapshot, repo: kit.repository.id, pull: env.pull, composed, runs: state.runs, reviewers: env.reviewers, policy: policyOf(env), now: kit.now(), resolvePersonThreads: env.resolvePersonThreads });
  const problems = drift({ preview, fresh: fresh.facts, done });
  if (problems.length > 0) {
    const renewed = await writeRound(env, { ...state, composed, repliesFile: preview.repliesFile ?? null });
    return { exit: EXIT.error, lines: ["calmer: the pull request changed since the preview (" + problems.join("; ") + "), so nothing was sent. This is the new preview:", ...previewLines(renewed)], errors: [{ message: "the pull request changed since the preview" }], data: { previewId: renewed.id } };
  }
  if (env.isTerminal && !(await confirmed(env, preview))) return { exit: EXIT.ok, lines: ["Nothing was sent."], data: { sent: 0 } };
  const aimed = { ...env.ref, nodeId: state.snapshot.review?.nodeId };
  const sent = await sendSteps({ preview, done, env: { ...env, ref: aimed }, plan: fresh.plan, texts });
  return { exit: sent.ok ? EXIT.ok : EXIT.error, lines: sent.lines, data: { sent: sent.lines.filter((line) => line.startsWith("sent ")).length } };
}
