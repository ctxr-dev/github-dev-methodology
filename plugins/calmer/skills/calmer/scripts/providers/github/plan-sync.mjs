import { ManifestError, markerOf, orderItems, renderBody } from "../../core/acceptance/plan-manifest.mjs";
import { clip } from "../../core/acceptance/finding.mjs";
import { EXIT } from "../../core/output.mjs";
import { RateLimited, RequestFailed } from "../../core/request/errors.mjs";
import { prepareProject, syncProjectItem } from "./plan-project.mjs";

const HOUR = 3_600_000;
export const CREATES_PER_HOUR = 400;
export const MIN_GAP_MS = 1000;

export function createPacer({ perHour = CREATES_PER_HOUR, gapMs = MIN_GAP_MS, now = Date.now, sleep = (ms) => new Promise((done) => setTimeout(done, ms)) } = {}) {
  const stamps = [];
  return async function pace() {
    for (;;) {
      const at = now();
      while (stamps.length > 0 && stamps[0] <= at - HOUR) stamps.shift();
      const last = stamps.at(-1);
      const wait = stamps.length >= perHour ? stamps[0] + HOUR - at : last !== undefined && at - last < gapMs ? last + gapMs - at : 0;
      if (wait <= 0) {
        stamps.push(at);
        return;
      }
      await sleep(wait);
    }
  };
}

const definite = (error) => error instanceof RateLimited || (error instanceof RequestFailed && error.status >= 400 && error.status < 500);
const line = (verb, item, entry) => `${verb} ${item.key} #${entry.number}`;
const refusal = (problems) => ({ exit: EXIT.error, lines: problems.map((problem) => `refused: ${problem}`), errors: problems.map((message) => ({ message })) });

function fieldInput(field, value, name) {
  if (field.options !== undefined) {
    const option = field.options.find((candidate) => candidate.name === String(value));
    return option === undefined ? { problem: `issue field "${name}" has no option "${clip(value, 30)}": use one of ${field.options.slice(0, 10).map((entry) => entry.name).join(", ")}` } : { input: { fieldId: field.id, singleSelectOptionId: option.id } };
  }
  if (field.dataType === "NUMBER") return Number.isFinite(Number(value)) ? { input: { fieldId: field.id, numberValue: Number(value) } } : { problem: `issue field "${name}" needs a number` };
  if (field.dataType === "DATE") return { input: { fieldId: field.id, dateValue: String(value) } };
  return { input: { fieldId: field.id, textValue: String(value) } };
}

export function prepareItem(item, pre, epicMarker = "label", project = null) {
  const problems = [];
  let typeId = null;
  const labelNames = [...item.labels];
  if (item.type !== null) {
    typeId = pre.types.get(item.type) ?? null;
    const fallback = `type:${item.type.toLowerCase()}`;
    const labelAllowed = epicMarker !== "type" || item.type.toLowerCase() !== "epic";
    if (typeId === null && labelAllowed && pre.labels.has(fallback)) labelNames.push(fallback);
    else if (typeId === null && labelAllowed) problems.push(`${item.key}: ${item.type} is not an issue type here and the label ${fallback} does not exist`);
    else if (typeId === null) problems.push(`${item.key}: ${item.type} is not an issue type here, and plan.epic_marker is "type", so an organization owner adds the type in GitHub's settings`);
  }
  const labelIds = [];
  for (const name of labelNames) {
    if (pre.labels.has(name)) labelIds.push(pre.labels.get(name));
    else if (!problems.some((entry) => entry.includes(`"${name}"`))) problems.push(`${item.key}: label "${clip(name, 40)}" does not exist: run calmer validate labels --fix`);
  }
  const fields = [];
  for (const [name, value] of item.fields) {
    const field = pre.fields.get(name);
    if (field === undefined) problems.push(`${item.key}: issue field "${clip(name, 40)}" is not available for this owner`);
    else {
      const made = fieldInput(field, value, name);
      if (made.problem === undefined) fields.push(made.input);
      else problems.push(`${item.key}: ${made.problem}`);
    }
  }
  const inProject = prepareProject(item, project);
  return { typeId, labelNames, labelIds, fields, projectFields: inProject.fields, problems: [...problems, ...inProject.problems] };
}

function mismatchesOf(item, issue, { planId, numbers, prepared }) {
  const found = [];
  if (!issue.body.includes(markerOf(planId, item.key))) found.push("the body marker is missing");
  if (prepared.typeId !== null && issue.typeName !== item.type) found.push(`the issue type is ${issue.typeName ?? "none"}, not ${item.type}`);
  for (const name of prepared.labelNames) if (!issue.labels.includes(name)) found.push(`label "${clip(name, 40)}" is missing`);
  if (item.parent !== null && issue.parent !== numbers.get(item.parent)) found.push(`the parent is ${issue.parent === null ? "none" : `#${issue.parent}`}, not #${numbers.get(item.parent)}`);
  for (const key of item.blockedBy) if (!issue.blockers.some((blocker) => blocker.number === numbers.get(key))) found.push(`the blocker #${numbers.get(key)} is missing`);
  for (const [name, value] of item.fields) if ((issue.fields.get(name) ?? "") !== String(value)) found.push(`field "${clip(name, 40)}" holds "${clip(issue.fields.get(name) ?? "", 30)}", not "${clip(value, 30)}"`);
  return found;
}

const freshState = (manifest) => ({ v: 1, plan_id: manifest.planId, repo: manifest.repo, items: {}, pending: {} });

function normalizeState(raw, manifest) {
  if (raw === null || raw === undefined) return freshState(manifest);
  const sound = raw.v === 1 && raw.plan_id === manifest.planId && raw.repo === manifest.repo && raw.items !== null && typeof raw.items === "object" && raw.pending !== null && typeof raw.pending === "object";
  const entries = sound ? Object.values(raw.items) : [];
  const waiting = sound ? Object.values(raw.pending) : [];
  if (!sound || entries.some((entry) => !Number.isInteger(entry?.number) || entry.number < 1 || typeof entry.id !== "string" || typeof entry.url !== "string") || waiting.some((entry) => typeof entry?.since !== "string" || Number.isNaN(Date.parse(entry.since)))) throw new ManifestError("the plan ledger is damaged or belongs to another plan");
  return { ...raw, items: { ...raw.items }, pending: { ...raw.pending } };
}

const projectNote = (plan, verb) => (plan.projectFields.length === 0 ? "" : ` and ${verb} project fields ${plan.projectFields.map((field) => field.name).join(", ")}`);

function dryLine(item, state, plan) {
  const entry = state.items[item.key];
  if (entry !== undefined) return `would keep ${item.key} #${entry.number}${projectNote(plan, "check")}`;
  return `would create ${item.key} "${clip(item.title, 60)}"${item.parent === null ? "" : ` under ${item.parent}`}${item.blockedBy.length === 0 ? "" : ` blocked by ${item.blockedBy.join(", ")}`}${plan.labelNames.length === 0 ? "" : ` with labels ${plan.labelNames.join(", ")}`}${projectNote(plan, "set")}`;
}

function dryRun(order, state, plans) {
  const lines = order.map((item) => dryLine(item, state, plans.get(item.key)));
  const toCreate = order.filter((item) => state.items[item.key] === undefined).length;
  return { exit: EXIT.ok, lines: [...lines, `dry run: ${toCreate} to create, ${order.length - toCreate} kept; nothing was written`], data: { dryRun: true, toCreate } };
}

export async function syncPlan({ store, manifest, ledger, dryRun: preview = false, milestone = "never", epicMarker = "label", pace = createPacer(), now = () => new Date() }) {
  let order;
  let state;
  try {
    order = orderItems(manifest.items);
    state = normalizeState(await ledger.read(), manifest);
  } catch (error) {
    if (error instanceof ManifestError) return { exit: EXIT.error, lines: [`refused: ${error.message}`], errors: [{ message: error.message }] };
    throw error;
  }
  const pre = await store.preflight();
  const project = manifest.project === null ? null : await store.project(manifest.project);
  if (manifest.project !== null && project === null) return refusal([`the project ${manifest.project.url} was not found or cannot be read with this token`]);
  const plans = new Map(order.map((item) => [item.key, prepareItem(item, pre, epicMarker, project)]));
  const problems = [...plans.values()].flatMap((plan) => plan.problems);
  if (problems.length > 0) return refusal(problems);
  if (preview) return dryRun(order, state, plans);
  const started = now().toISOString();
  const report = { created: [], adopted: [], kept: [], foreign: [], failed: [] };
  const numbers = new Map(Object.entries(state.items).map(([key, entry]) => [key, entry.number]));
  const owed = order.filter((item) => state.items[item.key] === undefined && state.pending[item.key] !== undefined).map((item) => Date.parse(state.pending[item.key].since));
  const recovered = owed.length === 0 ? [] : await store.findMarked({ planId: manifest.planId, since: new Date(Math.min(...owed)).toISOString(), creator: pre.viewer });
  let marked = null;
  const hitsFor = async (key) => [...(marked ??= await store.findMarked({ planId: manifest.planId })), ...recovered].filter((hit) => hit.key === key);
  const save = () => ledger.write(state);
  const adopt = async (item, hit) => {
    state.items[item.key] = { number: hit.number, id: hit.id, url: hit.url };
    delete state.pending[item.key];
    numbers.set(item.key, hit.number);
    await save();
    report.adopted.push(item.key);
  };
  let milestoneId = null;
  for (const item of order) {
    if (state.items[item.key] !== undefined) {
      report.kept.push(item.key);
      continue;
    }
    const hits = await hitsFor(item.key);
    const own = hits.filter((hit) => hit.author === pre.viewer).sort((a, b) => a.number - b.number);
    for (const hit of hits.filter((entry) => entry.author !== pre.viewer)) report.foreign.push(`foreign: #${hit.number} by ${clip(hit.author ?? "unknown", 40)} carries ${markerOf(manifest.planId, item.key).slice(5, -4)} and was not adopted`);
    if (own.length > 0) {
      await adopt(item, own[0]);
      continue;
    }
    if (milestoneId === null && (milestone === "any" || (milestone === "planned" && manifest.release !== null))) milestoneId = await store.ensureMilestone(manifest.release ?? manifest.planId);
    const plan = plans.get(item.key);
    const input = {
      repositoryId: pre.repositoryId, title: item.title, body: `${renderBody(item, numbers)}\n\n${markerOf(manifest.planId, item.key)}\n`,
      ...(plan.typeId === null ? {} : { issueTypeId: plan.typeId }), ...(item.parent === null ? {} : { parentIssueId: state.items[item.parent].id }),
      ...(plan.labelIds.length === 0 ? {} : { labelIds: plan.labelIds }), ...(plan.fields.length === 0 ? {} : { issueFields: plan.fields }), ...(milestoneId === null ? {} : { milestoneId }), ...(project === null ? {} : { projectV2Ids: [project.id] }),
    };
    state.pending[item.key] = { since: started };
    await save();
    await pace();
    let issue = null;
    try {
      issue = await store.create(input);
    } catch (error) {
      if (definite(error)) {
        delete state.pending[item.key];
        await save();
        report.failed.push(`${item.key}: ${clip(error.message, 120)}`);
        break;
      }
      const resolved = (await store.findMarked({ planId: manifest.planId, since: started, creator: pre.viewer })).filter((hit) => hit.key === item.key && hit.author === pre.viewer);
      if (resolved.length === 0) {
        report.failed.push(`${item.key}: the create ended with an unknown outcome and no issue of yours carries its marker: run the plan again to check`);
        break;
      }
      await adopt(item, resolved[0]);
      continue;
    }
    state.items[item.key] = { number: issue.number, id: issue.id, url: issue.url };
    delete state.pending[item.key];
    numbers.set(item.key, issue.number);
    await save();
    report.created.push(item.key);
  }
  const lines = [...order.filter((item) => report.created.includes(item.key)).map((item) => line("created", item, state.items[item.key])), ...order.filter((item) => report.adopted.includes(item.key)).map((item) => line("adopted", item, state.items[item.key])), ...report.foreign];
  const mismatches = [];
  if (report.failed.length === 0) {
    for (const item of order) {
      const entry = state.items[item.key];
      let issue = await store.readback(entry.number);
      if (issue === null) {
        mismatches.push(`${item.key} #${entry.number}: the issue could not be read back`);
        continue;
      }
      const missing = item.blockedBy.filter((key) => !issue.blockers.some((blocker) => blocker.number === numbers.get(key)));
      for (const key of missing) await store.addBlockedBy({ issueId: entry.id, blockingIssueId: state.items[key].id });
      if (missing.length > 0) issue = await store.readback(entry.number);
      for (const message of mismatchesOf(item, issue, { planId: manifest.planId, numbers, prepared: plans.get(item.key) })) mismatches.push(`${item.key} #${entry.number}: ${message}`);
      if (project !== null) for (const message of await syncProjectItem({ store, pace, project, entry, wanted: plans.get(item.key).projectFields })) mismatches.push(`${item.key} #${entry.number}: ${message}`);
    }
  }
  const failures = [...report.failed, ...mismatches.map((text) => `mismatch ${text}`)];
  const summary = `plan ${manifest.planId}: ${report.created.length} created, ${report.adopted.length} adopted, ${report.kept.length} unchanged`;
  return { exit: failures.length > 0 ? EXIT.error : EXIT.ok, lines: [...lines, ...failures, summary], data: { ...report, mismatches }, errors: failures.map((message) => ({ message })) };
}
