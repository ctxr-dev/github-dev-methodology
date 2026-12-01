import { fail, warn } from "../../core/acceptance/finding.mjs";
import { DEFAULT_FORM, validateAcceptance } from "../../core/acceptance/rules.mjs";
import { scoreReadiness } from "../../core/acceptance/readiness.mjs";

export const SIZES = Object.freeze({ target: 10, warn: 25, fail: 90 });
export const DEFAULT_LEVELS = 4;
export const FLOW_LEVELS = 3;
const MAX_WALK = 20;

export const levelsFor = (profile) => (profile === "flow" ? FLOW_LEVELS : DEFAULT_LEVELS);
const tag = (issue, found) => ({ number: issue.number, ...found });

export function treeOf(issues) {
  const byNumber = new Map(issues.map((issue) => [issue.number, issue]));
  const children = new Map();
  for (const issue of issues) {
    if (issue.parent === null || issue.parent === undefined) continue;
    if (!children.has(issue.parent)) children.set(issue.parent, []);
    children.get(issue.parent).push(issue.number);
  }
  return { byNumber, children };
}

function rootOf(byNumber, issue) {
  const seen = new Set([issue.number]);
  let current = issue;
  for (let step = 0; step < MAX_WALK; step += 1) {
    const parent = current.parent === null ? undefined : byNumber.get(current.parent);
    if (parent === undefined || seen.has(parent.number)) return current.number;
    seen.add(parent.number);
    current = parent;
  }
  return current.number;
}

export function validateIssues({ issues, mode = "warn", form = DEFAULT_FORM, since = null, touched = new Set() }) {
  const { byNumber } = treeOf(issues);
  const cutoff = since === null ? null : Date.parse(since);
  const findings = [];
  const legacy = new Map();
  let checked = 0;
  for (const issue of issues) {
    if (cutoff !== null && !touched.has(issue.number) && Date.parse(issue.updatedAt ?? 0) < cutoff) {
      const root = rootOf(byNumber, issue);
      legacy.set(root, (legacy.get(root) ?? 0) + 1);
      continue;
    }
    if (touched.size > 0 && cutoff === null && !touched.has(issue.number)) continue;
    checked += 1;
    for (const found of validateAcceptance({ body: issue.body, kind: issue.kind, form }).findings) findings.push(tag(issue, found));
    if (issue.kind === "epic") continue;
    const readiness = scoreReadiness({ body: issue.body, title: issue.title, labels: issue.labels, kind: issue.kind });
    if (readiness.ready) continue;
    const severity = mode === "block" ? fail : warn;
    for (const item of readiness.failing) findings.push(tag(issue, severity(`R${item.n}`, `readiness ${readiness.score}/${readiness.max}: point ${item.n} fails`, item.fix)));
  }
  return { findings, checked, legacy: [...legacy].map(([root, count]) => ({ root, count })) };
}

export function treeFindings({ issues, root, profile = null }) {
  const { byNumber, children } = treeOf(issues);
  if (!byNumber.has(root)) return { problem: `issue #${root} was not found`, findings: [], levels: 0 };
  const findings = [];
  const seen = new Set([root]);
  let frontier = [root];
  let levels = 1;
  while (frontier.length > 0) {
    const next = [];
    for (const number of frontier) {
      const kids = children.get(number) ?? [];
      if (kids.length >= SIZES.fail) findings.push({ number, ...fail("TR002", `#${number} has ${kids.length} children, which reaches the fail size of ${SIZES.fail}`, "link a successor epic with Relates-to and move the rest there") });
      else if (kids.length > SIZES.warn) findings.push({ number, ...warn("TR001", `#${number} has ${kids.length} children, over the warn size of ${SIZES.warn}`, `aim for about ${SIZES.target} children per parent`) });
      for (const kid of kids) {
        if (seen.has(kid)) findings.push({ number: kid, ...fail("TR004", `#${kid} sits in a loop of parents`, "remove one parent link to break the loop") });
        else {
          seen.add(kid);
          next.push(kid);
        }
      }
    }
    if (next.length > 0) levels += 1;
    frontier = next;
  }
  const allowed = levelsFor(profile);
  if (levels > allowed) findings.push({ number: root, ...fail("TR003", `the tree under #${root} has ${levels} levels; the ${profile ?? "default"} profile allows at most ${allowed}`, "flatten the tree or split it into two epics") });
  return { findings, levels };
}

export function upChain({ issues, number }) {
  const { byNumber } = treeOf(issues);
  const chain = [];
  const seen = new Set();
  let current = byNumber.get(number);
  while (current !== undefined && !seen.has(current.number) && chain.length < MAX_WALK) {
    chain.push(current.number);
    seen.add(current.number);
    current = current.parent === null ? undefined : byNumber.get(current.parent);
  }
  const blockers = chain.flatMap((member) => byNumber.get(member).blockers.filter((blocker) => blocker.state === "OPEN").map((blocker) => ({ number: member, blocker: blocker.number })));
  return { found: byNumber.has(number), chain, blockers };
}
