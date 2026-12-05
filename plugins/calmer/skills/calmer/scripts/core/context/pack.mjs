import { readFileSync, statSync } from "node:fs";
import { BODY_CAP, TOO_LONG, parseBody, sectionOf } from "../acceptance/parse.mjs";
import { adviseBrief, decideStart } from "../acceptance/readiness.mjs";
import { VERIFY_FLAG, authorTrusted, flagVerify, stripMarkers, wrapForge } from "../acceptance/untrusted.mjs";
import { matchPerson } from "../reviewers/people.mjs";
import { escapeRefused } from "../text-classes.mjs";

export const PACK_MAX_CHARS = 4000;
export const BRIEF_TOO_LONG = "the brief file is longer than 64 KB, so it was not read: shorten it";

const CUT_NOTE = `cut: the rest does not fit in ${PACK_MAX_CHARS} characters`;
const MAX_ANCESTORS = 5;
const MAX_DECISIONS = 5;
const MAX_ITEM_CHARS = 400;
const MAX_PERMISSION_READS = 30;
const READ_ASSOCIATIONS = new Set(["owner", "member", "collaborator"]);
const UNCHANGED = /^unchanged\b/i;
const VERIFY_START = /^\s*(?:[-*]\s+)?(?:\[[ xX]\]\s+)?VERIFY:/;
const BRIEF_SOURCE = "brief file";

const size = (lines) => lines.join("\n").length + 1;
const clip = (text) => (text.length > MAX_ITEM_CHARS ? `${text.slice(0, MAX_ITEM_CHARS)}...` : text);
const reasonOf = (error) => clip(escapeRefused(String(error?.message ?? error)));
const labelOf = (key) => escapeRefused(String(key)).slice(0, 80);
const lowered = (value) => String(value ?? "none").toLowerCase();
const filled = (lines) => lines.map((line) => line.trim()).filter((line) => line !== "");
const itemsOf = (lines, who, association) => lines.map((text) => ({ who, association, text: clip(text) }));
const note = (...lines) => ({ notes: lines });

function readBriefFile(path) {
  const stat = statSync(path);
  if (!stat.isFile()) throw new Error("it is not a regular file");
  if (stat.size > BODY_CAP) throw new Error(BRIEF_TOO_LONG);
  return readFileSync(path, "utf8");
}

const MARKER_ANYWHERE = /<!--\s*(?:plan|lease|claim)\s*[=:][\s\S]{0,512}?(?:-->|$)/gi;
const MARKER_PASSES = 4;

function cleaned(text) {
  let current = stripMarkers(text);
  for (let pass = 0; pass < MARKER_PASSES; pass += 1) {
    const next = stripMarkers(current.replace(MARKER_ANYWHERE, ""));
    if (next === current) return current;
    current = next;
  }
  return current.replaceAll("<!--", "<!- -");
}

const notVerify = (lines) => filled(lines).filter((line) => !VERIFY_START.test(line));
const scenarioLines = (scenario) => [`Scenario: ${scenario.title}`, ...notVerify(scenario.lines)];

function bodyParts(text) {
  if (Buffer.byteLength(text) > BODY_CAP) return { tooLong: true, clean: "", acceptance: [], unchanged: [] };
  const clean = cleaned(text);
  const parsed = parseBody(clean);
  if (parsed.tooLong) return { tooLong: true, clean: "", acceptance: [], unchanged: [] };
  const section = sectionOf(parsed, "acceptance");
  const scenarios = section?.scenarios ?? [];
  const own = notVerify(section === undefined ? clean.split("\n") : section.lines);
  const acceptance = [...own, ...scenarios.filter((item) => !UNCHANGED.test(item.title)).flatMap(scenarioLines)];
  return { tooLong: false, clean, acceptance, unchanged: scenarios.filter((item) => UNCHANGED.test(item.title)).flatMap(scenarioLines) };
}

function decisionsOf(body) {
  const section = sectionOf(parseBody(cleaned(body)), "decision log");
  return section === undefined ? [] : filled(section.lines).slice(-MAX_DECISIONS);
}

async function ancestorsOf(workItems, item) {
  const seen = new Set([item.number]);
  const found = [];
  const notes = [];
  let next = item.parent;
  while (Number.isInteger(next) && !seen.has(next) && found.length < MAX_ANCESTORS) {
    seen.add(next);
    let parent = null;
    try {
      parent = await workItems.get(next);
    } catch (error) {
      notes.push(`ancestor ${next} could not be read: ${reasonOf(error)}`);
      break;
    }
    if (parent === null || parent === undefined) break;
    found.push(parent);
    next = parent.parent;
  }
  return { found, notes };
}

function trustReader(permissionOf) {
  const cache = new Map();
  return (login) => {
    if (!cache.has(login)) cache.set(login, cache.size < MAX_PERMISSION_READS ? authorTrusted(permissionOf, login) : false);
    return cache.get(login);
  };
}

const reviewerEntries = (reviewers) => Object.values(reviewers ?? {}).filter((entry) => entry !== null && typeof entry === "object").map((entry) => ({ kind: entry.kind, id: entry.id ?? null, available: typeof entry.id === "string" && entry.id !== "" }));
const isReviewer = (entries, comment) => entries.some((entry) => matchPerson(entry, { id: comment.id, kind: comment.kind }));

async function commentsOf({ workItems, trustOf, reviewers }, number) {
  if (typeof workItems?.comments !== "function") return { kept: [], left: [], notes: [] };
  let comments = [];
  try {
    comments = await workItems.comments(number);
  } catch (error) {
    return { kept: [], left: [], notes: [`the comments of issue ${number} could not be read: ${reasonOf(error)}`] };
  }
  const kept = [];
  const left = [];
  for (const comment of comments) {
    const allowed = isReviewer(reviewers, comment) || (READ_ASSOCIATIONS.has(lowered(comment.association)) && (await trustOf(comment.who)));
    (allowed ? kept : left).push(comment);
  }
  return { kept, left, notes: [] };
}

async function issueSource(deps, key) {
  const number = Number(key);
  if (!Number.isInteger(number) || number < 1 || typeof deps.workItems?.get !== "function") return null;
  let item = null;
  try {
    item = await deps.workItems.get(number);
  } catch (error) {
    return { name: `issue ${number}`, ...note(`issue ${number} could not be read: ${reasonOf(error)}`) };
  }
  if (item === null || item === undefined) return { name: `issue ${number}`, ...note(`issue ${number} was not found`) };
  const who = item.author?.login ?? "unknown";
  const association = lowered(item.author?.association);
  const trusted = await deps.trustOf(item.author?.login);
  const { found: ancestors, notes: ancestorNotes } = await ancestorsOf(deps.workItems, item);
  const comments = await commentsOf(deps, number);
  const ancestorItems = ancestors.flatMap((parent) => itemsOf([`Ancestor: ${parent.title}`, ...decisionsOf(parent.body).map((line) => `Decision: ${line}`)], parent.author?.login ?? "unknown", lowered(parent.author?.association)));
  const openBlockers = (item.blockers ?? []).filter((blocker) => String(blocker.state).toUpperCase() === "OPEN" && Number.isInteger(blocker.number));
  return { name: `issue ${number}`, who, association, body: item.body ?? "", trusted, tooLong: TOO_LONG, ancestorItems, openBlockers, comments, notes: ancestorNotes, advise: false };
}

function briefSource(deps, briefFile) {
  let text;
  try {
    text = deps.readFile(briefFile);
  } catch (error) {
    return { name: BRIEF_SOURCE, ...note(`the brief file could not be read: ${reasonOf(error)}`) };
  }
  return { name: BRIEF_SOURCE, who: BRIEF_SOURCE, association: "none", body: text, trusted: false, tooLong: BRIEF_TOO_LONG, ancestorItems: [], openBlockers: [], comments: { kept: [], left: [], notes: [] }, notes: [], advise: true };
}

function fitBlock(source, items, budget) {
  if (items.length === 0) return { lines: [], cut: false };
  const build = (count) => wrapForge(source, items.slice(0, count)).split("\n");
  let low = 0;
  let high = items.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (size(build(middle)) <= budget) low = middle;
    else high = middle - 1;
  }
  return low === 0 ? { lines: [], cut: true } : { lines: build(low), cut: low < items.length };
}

function fitLines(lines, budget) {
  const kept = [];
  let used = 0;
  for (const line of lines) {
    if (used + line.length + 1 > budget) return { lines: kept, cut: true };
    kept.push(line);
    used += line.length + 1;
  }
  return { lines: kept, cut: false };
}

function sectionsOf(source, parts, key) {
  const verify = flagVerify(parts.clean, { trusted: source.trusted });
  const flagged = verify.some((entry) => entry.flag !== null);
  const verifySource = flagged ? `${source.name} verify lines, ${VERIFY_FLAG}` : `${source.name} verify lines`;
  const { who, association } = source;
  const { kept, left } = source.comments;
  const advice = source.advise ? decideStart({ mode: "warn", result: adviseBrief(parts.clean, { trusted: false }).result }).lines : [];
  const blockers = source.openBlockers.length === 0 ? [] : [`blocked by open issues: ${source.openBlockers.map((blocker) => `#${blocker.number}`).join(", ")}`];
  const leftOut = left.length === 0 ? [] : [`left out of this context: ${left.length} comment${left.length === 1 ? "" : "s"} by people without write access (${left.map((comment) => escapeRefused(String(comment.who))).join(", ")}). They are listed here for you and are not part of the context.`];
  return {
    header: { lines: [`context for ${labelOf(key)}, read from ${source.name} just now and stored nowhere:`] },
    blockers: { lines: blockers },
    unchanged: { source: source.name, items: itemsOf(parts.unchanged, who, association) },
    verify: { source: verifySource, items: itemsOf(verify.map((entry) => `VERIFY: ${entry.line}`), who, association) },
    acceptance: { source: source.name, items: itemsOf(parts.acceptance, who, association) },
    ancestors: { source: `${source.name} ancestors`, items: source.ancestorItems },
    comments: { source: `${source.name} comments`, items: kept.map((comment) => ({ who: String(comment.who), association: lowered(comment.association), text: clip(stripMarkers(comment.text)) })) },
    leftOut: { lines: leftOut },
    advice: { lines: advice },
  };
}

const PRIORITY = Object.freeze(["header", "blockers", "unchanged", "verify", "acceptance", "ancestors", "comments", "leftOut", "advice"]);
const DISPLAY = Object.freeze(["header", "blockers", "acceptance", "unchanged", "verify", "ancestors", "comments", "leftOut", "advice"]);

function assemble(sections, notes) {
  let budget = PACK_MAX_CHARS - size([CUT_NOTE]);
  let cut = false;
  const fitted = {};
  for (const id of PRIORITY) {
    const section = sections[id];
    const result = section.items === undefined ? fitLines(section.lines, budget) : fitBlock(section.source, section.items, budget);
    fitted[id] = result.lines;
    budget -= result.lines.length === 0 ? 0 : size(result.lines);
    cut = cut || result.cut;
  }
  const extra = fitLines(notes, budget);
  cut = cut || extra.cut;
  const lines = [...DISPLAY.flatMap((id) => fitted[id]), ...extra.lines];
  return cut ? [...lines, CUT_NOTE] : lines;
}

async function build({ config, workItems, permissionOf, readFile }, { key, briefFile }) {
  const deps = { workItems, readFile, trustOf: trustReader(permissionOf), reviewers: reviewerEntries(config("review.reviewers")) };
  const source = briefFile === null ? (config("tracker.kind") === "github" ? await issueSource(deps, key) : null) : briefSource(deps, briefFile);
  if (source === null) return null;
  if (source.body === undefined) return [`context for ${labelOf(key)}: ${source.notes.join(" ")}`];
  const parts = bodyParts(source.body);
  const notes = [...(parts.tooLong ? [source.tooLong] : []), ...source.notes, ...source.comments.notes];
  return assemble(sectionsOf(source, parts, key), notes);
}

export function createContextPack({ config, workItems = null, permissionOf = null, readFile = readBriefFile }) {
  return async function contextPack({ key, briefFile = null }) {
    try {
      return await build({ config, workItems, permissionOf, readFile }, { key, briefFile });
    } catch (error) {
      return [`context for ${labelOf(key)}: could not be built: ${reasonOf(error)}`];
    }
  };
}
