import { readFileSync, statSync } from "node:fs";
import { basename, resolve } from "node:path";
import { BODY_CAP } from "../core/acceptance/parse.mjs";
import { VERIFY_FLAG, flagVerify, stripMarkers, wrapForge } from "../core/acceptance/untrusted.mjs";
import { EXIT } from "../core/output.mjs";
import { planSlices, readTask } from "../core/status/slices.mjs";
import { escapeRefused } from "../core/text-classes.mjs";
import { parseArgs, usageFailure } from "../core/worktrees/command.mjs";

const USAGE = "calmer split <task-file> [--per <scenarios>]";
export const meta = { description: "print a plan that splits a big change into pull requests that fit the size limit", surfaces: ["claude", "omp", "codex"], needs: [], usage: USAGE, canary: { args: ["--bogus"] } };

const SOURCE = "task file";
const OWN_RULES = "If you or your repository have a rule of your own for splitting, follow it instead of this plan.";
const PER = /^[1-9]\d*$/;
const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
const failure = (...lines) => ({ exit: EXIT.error, lines, errors: lines.map((message) => ({ message })) });
const block = (source, texts) => wrapForge(source, texts.map((text) => ({ who: SOURCE, association: "none", text }))).split("\n");

function readFileText(path) {
  const stat = statSync(path);
  if (!stat.isFile()) throw new Error("it is not a regular file");
  if (stat.size > BODY_CAP) throw new Error("it is longer than 64 KB");
  return readFileSync(path, "utf8");
}

function linesOf({ name, slices, count, unchanged, verify }) {
  const lines = [`Slice plan for ${name}: ${plural(count, "scenario")} in ${plural(slices.length, "slice")}.`, OWN_RULES];
  if (count === 1) lines.push("There is one scenario, so there is nothing to split.");
  slices.forEach((slice, index) => lines.push(`Slice ${index + 1} of ${slices.length}:`, ...block(`${SOURCE}, slice ${index + 1} of ${slices.length}`, slice)));
  if (unchanged.length > 0) lines.push("Every slice keeps these unchanged:", ...block(`${SOURCE}, unchanged checks`, unchanged));
  if (verify.length > 0) lines.push(`Every slice passes these checks (${VERIFY_FLAG}):`, ...block(`${SOURCE} verify lines, ${VERIFY_FLAG}`, verify.map((entry) => `VERIFY: ${entry.line}`)));
  return [...lines, "Open the slices in this order. Each pull request says which slice it is and what comes next."];
}

export async function run(args, ctx = {}) {
  const parsed = parseArgs(args, { values: ["--per"] });
  const per = parsed.options.per === undefined ? null : parsed.options.per;
  if (parsed.problems.length > 0 || parsed.positional.length !== 1 || (per !== null && !PER.test(per))) return usageFailure(...parsed.problems, `usage: ${USAGE}`);
  const path = resolve(ctx.cwd ?? ctx.runtime?.cwd ?? process.cwd(), parsed.positional[0]);
  let text;
  try {
    text = readFileText(path);
  } catch (error) {
    return failure(`calmer: the task file could not be read: ${escapeRefused(error.message)}`);
  }
  const task = readTask(stripMarkers(text));
  if (task.scenarios.length === 0) return failure("calmer: the task file holds no scenarios, so there is nothing to split: add them under ## Acceptance as #### Scenario: <title>");
  const slices = planSlices(task.scenarios, { per: per === null ? null : Number(per) });
  const verify = flagVerify(text, { trusted: false });
  const name = escapeRefused(basename(path));
  const data = { file: path, scenarios: task.scenarios.length, slices: slices.map((scenarios, index) => ({ n: index + 1, scenarios })), unchanged: task.unchanged, verify };
  return { exit: EXIT.ok, lines: linesOf({ name, slices, count: task.scenarios.length, unchanged: task.unchanged, verify }), data };
}
