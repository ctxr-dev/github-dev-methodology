import { wrapForge } from "../acceptance/untrusted.mjs";
import { fill } from "../drift/copy.mjs";
import { EXIT } from "../output.mjs";
import { findDuplicates, searchTerms } from "./duplicates.mjs";
import { runPreflight } from "./preflight.mjs";
import { buildPrivateReport } from "./private-report.mjs";

export const SECURITY_ANSWERS = Object.freeze(["no", "yes", "unsure"]);
const SECURITY_QUESTION = "ask the user: could this let someone get around a lock or leak a secret?";
const HISTORY_SKIPPED = "history search: skipped until the local copy exists";
const FAILING_QUESTION = "ask the user: which command failed, and what was the first line of its error?";
const FAILING_NEXT = "then run this command again with --security no --command <command> --error <first error line>";

const hitName = (hit) => (Number.isInteger(hit.number) ? `${hit.kind} #${hit.number}` : `a ${hit.kind} entry`);

const hitLine = (hit) => `hit: ${hitName(hit)} (${hit.state})${hit.url === null ? "" : ` ${hit.url}`}`;

const titlesBlock = (hits) => wrapForge("the search for duplicates", hits.map((hit) => ({ who: hitName(hit), association: "title", text: hit.title })));

const withoutTitle = ({ title, ...rest }) => rest;

const duplicateQuestion = (copy, hit) => fill(copy.texts["CT-DUPLICATE"], { title: hitName(hit), state: hit.state, date: hit.date ?? "no date shown", link: hit.url ?? "in the history of the local copy" });

function chooseLines(copy, mode) {
  if (mode === "issue") return ["pull requests are closed to outsiders, so this can only be an issue.", "if the user agrees, run: calmer contribute send --issue-only --text-file <file>"];
  return [copy.texts["CT-FIX-OR-ISSUE"], "if the user picks Issue only, run: calmer contribute send --issue-only --text-file <file>", "if the user picks Fix and send, run: calmer contribute start"];
}

export async function runEntry({ deps, bundle, driftId, answers }) {
  const pre = await runPreflight({ upstream: deps.upstream, installed: deps.installed });
  if (pre.stop !== null) return { exit: EXIT.notReady, lines: pre.lines, data: { stage: "stopped", stop: pre.stop } };
  if (answers.security === undefined) {
    const next = "then run this command again with --security no, --security yes or --security unsure";
    return { exit: EXIT.ok, lines: [...pre.lines, SECURITY_QUESTION, next], data: { stage: "security", mode: pre.mode } };
  }
  if (answers.security !== "no") {
    const report = buildPrivateReport({ bundle, policy: pre.policy, checks: deps.checks, ports: deps.ports });
    return { exit: report.ok ? EXIT.ok : EXIT.error, lines: report.ok ? [...pre.lines, ...report.lines] : report.lines, data: { stage: "private-report" } };
  }
  const terms = searchTerms({ bundle, driftId });
  if (terms.length === 0) return { exit: EXIT.ok, lines: [...pre.lines, FAILING_QUESTION, FAILING_NEXT], data: { stage: "failing" } };
  const found = await findDuplicates({ upstream: deps.upstream, terms, distinct: answers.distinct, history: deps.history });
  if (!found.ok) return { exit: EXIT.error, lines: [...pre.lines, `calmer: a search failed, so nothing is known and the flow stops: ${found.reason}`], data: { stage: "search-failed" } };
  const skipped = deps.history === null ? [HISTORY_SKIPPED] : [];
  if (found.hits.length > 0) {
    const block = titlesBlock(found.hits);
    return { exit: EXIT.notReady, lines: [...pre.lines, ...skipped, ...found.hits.map(hitLine), ...block.split("\n"), duplicateQuestion(deps.copy, found.hits[0]), "for each hit the user calls different, run this command again with --distinct <number>"], data: { stage: "duplicate", hits: found.hits.map(withoutTitle), untrusted: block } };
  }
  return { exit: EXIT.ok, lines: [...pre.lines, ...skipped, ...chooseLines(deps.copy, pre.mode)], data: { stage: pre.mode === "issue" ? "issue-only" : "choose", mode: pre.mode, hits: [] } };
}
