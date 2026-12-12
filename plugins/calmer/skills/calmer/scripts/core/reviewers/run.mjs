import { identityOf } from "./identity.mjs";
import { planRequests } from "./plan.mjs";

const GROUPS = Object.freeze(["userLogins", "botLogins", "teamSlugs"]);
const KIND_OF = Object.freeze({ userLogins: "human", botLogins: "bot", teamSlugs: "team" });
const none = () => ({ userLogins: [], botLogins: [], teamSlugs: [] });
const namesOf = (wanted) => GROUPS.flatMap((group) => wanted[group]);
const merged = (left, right) => Object.fromEntries(GROUPS.map((group) => [group, [...new Set([...left[group], ...(right[group] ?? [])])]]));

export const IGNORED = "request-ignored";
export const NO_REVIEWS = "this profile does not use reviews";

const nativeSourceOn = (snapshot) => snapshot.review?.codeowners != null || (snapshot.review?.rules ?? []).length > 0;

function settleMillis({ snapshot, settings, justReadied, now }) {
  if (!nativeSourceOn(snapshot)) return 0;
  const full = settings.settleSeconds * 1000;
  if (justReadied) return full;
  const readyAt = snapshot.review?.readyAt == null ? null : Date.parse(snapshot.review.readyAt);
  return readyAt === null ? 0 : Math.max(0, full - (now() - readyAt));
}

function missingAfter(wanted, snapshot) {
  const review = snapshot.review ?? {};
  const present = new Set([
    ...snapshot.requested.map((row) => identityOf(row.who.kind, row.who.login)),
    ...(review.asked ?? []).map((row) => identityOf(row.kind, row.login)),
    ...(review.requestedTeams ?? []).map((team) => identityOf("team", team.slug)),
  ]);
  return GROUPS.flatMap((group) => wanted[group].filter((name) => !present.has(identityOf(KIND_OF[group], name))));
}

function without(wanted, snapshot) {
  const author = snapshot.author.login.toLowerCase();
  return Object.fromEntries(GROUPS.map((group) => [group, wanted[group].filter((name) => name.toLowerCase() !== author)]));
}

const aimed = (ref, snapshot) => ({ ...ref, nodeId: snapshot.review?.nodeId });

function loadsOptionOf(reviewers, settings) {
  if (!Number.isInteger(settings.perPersonCap)) return undefined;
  const humans = reviewers.filter((entry) => entry.kind === "human").map((entry) => entry.who);
  return humans.length === 0 ? undefined : { loads: humans };
}

async function markReady({ changeHost, ref, dryRun, lines }) {
  if (dryRun) lines.push("dry run: would mark the pull request ready");
  else {
    await changeHost.requestReviews(ref, { ...none(), union: true, ready: true });
    lines.push("marked the pull request ready");
  }
}

export async function runRequestReviews({ changeHost, ref, reviewers, settings, ready = false, dryRun = false, sleep, now = Date.now, outcomesOf = () => [], planRerequests = () => none() }) {
  if (!changeHost?.snapshot || !changeHost?.requestReviews) return { exit: 0, lines: [NO_REVIEWS], data: { wrote: false } };
  const lines = [];
  let snapshot = await changeHost.snapshot(ref);
  const justReadied = ready && snapshot.draft;
  if (justReadied) await markReady({ changeHost, ref: aimed(ref, snapshot), dryRun, lines });
  const wait = settleMillis({ snapshot, settings, justReadied, now });
  if (wait > 0) await sleep(wait);
  snapshot = justReadied && dryRun ? { ...snapshot, draft: false } : await changeHost.snapshot(ref, loadsOptionOf(reviewers, settings));
  const plan = planRequests({ snapshot, reviewers, settings });
  lines.push(...plan.notes);
  if (plan.stop !== undefined) return { exit: 0, lines, data: { wrote: justReadied && !dryRun, stop: plan.stop } };
  const wanted = without(merged(plan, planRerequests(snapshot, outcomesOf(snapshot))), snapshot);
  for (const skipped of plan.skipped) lines.push(skipped.why);
  if (namesOf(wanted).length === 0) return { exit: 0, lines: [...lines, "nothing to request"], data: { wrote: justReadied && !dryRun, requested: wanted } };
  if (dryRun) return { exit: 0, lines: [...lines, `dry run: would request ${namesOf(wanted).join(", ")}`], data: { wrote: false, requested: wanted } };
  const result = await changeHost.requestReviews(aimed(ref, snapshot), { ...wanted, union: true });
  if (result?.unavailable) return { exit: 0, lines: [...lines, `unavailable: ${result.reason}`], data: { wrote: true, requested: none() } };
  const missing = missingAfter(wanted, await changeHost.snapshot(ref));
  lines.push(`requested ${namesOf(wanted).join(", ")}`, ...missing.map((name) => `${IGNORED}: ${name}`));
  return { exit: missing.length === 0 ? 0 : 1, lines, data: { wrote: true, requested: wanted, missing } };
}
