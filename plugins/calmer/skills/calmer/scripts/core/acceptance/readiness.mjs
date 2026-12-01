import { MAX_SCENARIOS } from "./finding.mjs";
import { TOO_LONG, bulletsOf, hasContent, parseBody, sectionOf } from "./parse.mjs";
import { flagVerify } from "./untrusted.mjs";

export const MODES = Object.freeze({ block: "strict", warn: "advisory", ask: "dynamic" });
export const MAX_POINTS = 10;
export const PASS_MARK = 8;
export const MAX_ACTION_ITEMS = 7;

const RISKY = /\b(?:auth(?:entication|orization)?|sign-?in|passwords?|secrets?|credentials?|migrations?|broad refactor|rewrite)\b/i;
const COMMAND = /`(?:node|npm|pnpm|calmer|make|pytest|go)\s[^`\n]*`/;
const PATH_OR_SPAN = /`[^`\n]+`|\b[\w-]+\/[\w./-]+\.\w{1,5}\b/;

const textOf = (parsed, key) => {
  const section = sectionOf(parsed, key);
  if (section === undefined) return "";
  return [...section.lines, ...section.code, ...section.scenarios.flatMap((scenario) => [...scenario.lines, ...scenario.code])].join("\n");
};

const POINTS = Object.freeze([
  { n: 1, test: (c) => c.why.trim().length >= 30, fix: "write 1 to 3 sentences under ## Why: the problem and the outcome wanted" },
  { n: 2, test: (c) => PATH_OR_SPAN.test(c.pointers), fix: "name a file, symbol or pattern under ## Implementation pointers" },
  { n: 3, test: (c) => COMMAND.test(c.text), fix: "give one verbatim command with its flags in backticks" },
  { n: 4, test: (c) => /->\s+\S/.test(c.acceptance) || /\bTHEN\b[^\n]*(?:`[^`\n]+`|"[^"\n]+"|\d)/.test(c.acceptance), fix: "state an observable result such as an exit code or an output literal" },
  { n: 5, test: (c) => /UNCHANGED:|scenario:\s*unchanged/i.test(c.raw), fix: "add an UNCHANGED check that stays green on base" },
  { n: 6, test: (c) => /out of scope|non-goals?/i.test(c.text), fix: "add an out-of-scope item" },
  { n: 7, test: (c) => /\b(?:prefer|avoid|do not|don't|never|must not|instead of)\b/i.test(c.text), fix: "state a preferred or banned approach" },
  { n: 8, test: (c) => hasContent(c.testPlan.split("\n")), fix: "fill ## Test plan with commands that pass on the default branch" },
  { n: 9, test: (c) => /\b(?:stop|escalate|needs-human)\b|\bask\b/i.test(c.text), fix: "add a stop condition: when the agent must stop and ask" },
  { n: 10, test: (c) => c.actions >= 1 && c.actions <= MAX_ACTION_ITEMS, fix: `keep ## Action items between 1 and ${MAX_ACTION_ITEMS} bullets` },
]);

function gatesOf({ title, labels, kind, parsed }) {
  const acceptance = sectionOf(parsed, "acceptance");
  const scenarios = (acceptance?.scenarios ?? []).filter((scenario) => !/^unchanged\b/i.test(scenario.title));
  return [
    { id: "G1", ok: !RISKY.test(`${title} ${labels.join(" ")}`), fix: "hand this to a person: sign-in, secrets, migrations and wide rewrites are not agent work" },
    { id: "G2", ok: kind !== "epic" && sectionOf(parsed, "children") === undefined && scenarios.length <= MAX_SCENARIOS, fix: "split it: one issue is one deliverable" },
  ];
}

export function scoreReadiness({ body, title = "", labels = [], kind = "feature" }) {
  const parsed = parseBody(body);
  if (parsed.tooLong) return { score: 0, max: MAX_POINTS, passMark: PASS_MARK, ready: false, gates: [], points: [{ n: 0, ok: false, fix: TOO_LONG }], failing: [{ n: 0, fix: TOO_LONG }] };
  const context = {
    raw: String(body ?? ""), text: parsed.sections.map((section) => `${section.title}\n${textOf(parsed, section.key)}`).join("\n"),
    why: textOf(parsed, "why"), pointers: textOf(parsed, "implementation pointers"), acceptance: textOf(parsed, "acceptance"),
    testPlan: textOf(parsed, "test plan"), actions: bulletsOf(sectionOf(parsed, "action items")?.lines ?? []).length,
  };
  const points = POINTS.map(({ n, test, fix }) => ({ n, ok: test(context), fix }));
  const gates = gatesOf({ title, labels, kind, parsed });
  const score = points.filter((point) => point.ok).length;
  const failing = [...gates.filter((gate) => !gate.ok).map(({ id, fix }) => ({ n: id, fix })), ...points.filter((point) => !point.ok).map(({ n, fix }) => ({ n, fix }))];
  return { score, max: MAX_POINTS, passMark: PASS_MARK, ready: score >= PASS_MARK && gates.every((gate) => gate.ok), gates, points, failing };
}

export function decideStart({ mode, result }) {
  const kind = MODES[mode] ?? "advisory";
  const fixes = result.failing.map((item) => `point ${item.n}: ${item.fix}`);
  if (result.ready) return { decision: "start", mode: kind, lines: [`readiness ${result.score}/${result.max}`] };
  const head = `readiness ${result.score}/${result.max}, ${result.passMark} needed with both gates met`;
  if (kind === "strict") return { decision: "refuse", mode: kind, lines: [head, ...fixes] };
  if (kind === "dynamic") return { decision: "ask", mode: kind, lines: [head, ...fixes, "ask the user: check this task strictly, or only warn"] };
  return { decision: "start", mode: kind, lines: [head, ...fixes] };
}

export const adviseBrief = (text, { trusted = false } = {}) => ({ result: scoreReadiness({ body: text }), verify: flagVerify(text, { trusted }) });
