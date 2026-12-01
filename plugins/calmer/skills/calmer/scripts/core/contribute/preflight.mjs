import { UPSTREAM_SLUG } from "./record.mjs";

const NUMBERS = /\d+/g;

function versionParts(tag) {
  return String(tag ?? "").replace(/^v/i, "").split("-")[0].match(NUMBERS)?.map(Number) ?? [];
}

export function isNewer(latest, installed) {
  const wanted = versionParts(latest);
  const have = versionParts(installed);
  if (wanted.length === 0) return false;
  for (let index = 0; index < Math.max(wanted.length, have.length); index += 1) {
    const difference = (wanted[index] ?? 0) - (have[index] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  return false;
}

function stopFor(viewer, policy, installed) {
  if (isNewer(policy.latestRelease, installed)) return { stop: "update", line: `Calmer ${installed} is older than the latest release ${policy.latestRelease}. Update Calmer first, then try again.` };
  if (viewer.permission === "write" || policy.permission === "write") return { stop: "write", line: `You can write to ${UPSTREAM_SLUG}, so no fork is needed. Use calmer work in the project directly.` };
  if (policy.pullRequests === "closed" && policy.issues === "closed") return { stop: "closed", line: `${UPSTREAM_SLUG} takes no pull requests and no issues from outsiders right now. Nothing was done.` };
  return null;
}

export async function runPreflight({ upstream, installed }) {
  const viewer = await upstream.viewer();
  const policy = await upstream.repoPolicy();
  const facts = [
    `check: ${viewer.login} on GitHub, ${viewer.tokenKind} token, ${viewer.permission} access to ${UPSTREAM_SLUG}`,
    `check: pull requests ${policy.pullRequests}, issues ${policy.issues}`,
    `check: Calmer ${installed}, latest release ${policy.latestRelease ?? "none"}`,
  ];
  const stopped = stopFor(viewer, policy, installed);
  if (stopped !== null) return { stop: stopped.stop, mode: null, viewer, policy, lines: [...facts, stopped.line] };
  const issueOnly = policy.pullRequests === "closed";
  const lines = issueOnly ? [...facts, "pull requests are closed to outsiders, so this can only be an issue."] : facts;
  return { stop: null, mode: issueOnly ? "issue" : "fix", viewer, policy, lines };
}
