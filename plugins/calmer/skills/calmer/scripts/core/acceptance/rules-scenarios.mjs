import { MANUAL_KINDS, MAX_MANUAL_RATIO, MAX_SCENARIOS, RUNNERS, clip, fail, warn } from "./finding.mjs";
import { runnerOf } from "./rules-commands.mjs";

const STEP = /^\s*[-*]\s+(GIVEN|WHEN|THEN|AND|BUT|VERIFY)\b:?\s*(.*)$/;
const COMMAND_FORM = /^`([^`\n]+)`\s+->\s+(\S.*)$/;
const MANUAL_FORM = new RegExp(`^manual\\((${MANUAL_KINDS.join("|")})\\)\\s+\\S`);
const LITERAL = /`[^`\n]+`|"[^"\n]+"|\d|SHALL CONTINUE TO/;
const FAILURE_WORDS = /\b(?:error|reject|refuse|fail|invalid|denied|unknown)\b|exit [1-9]/i;

const stepsOf = (scenario) => scenario.lines.map((line) => STEP.exec(line)).filter((match) => match !== null).map((match) => ({ word: match[1], text: match[2].trim() }));
const slugOf = (title) => title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function scenarioProblems(scenario, { combined }) {
  const steps = stepsOf(scenario);
  const where = `scenario "${clip(scenario.title, 40)}"`;
  const found = [];
  const when = steps.findIndex((step) => step.word === "WHEN");
  const then = steps.findIndex((step) => step.word === "THEN");
  if (when < 0 || then < 0 || then < when) found.push(fail("B2", `${where} needs a WHEN before a THEN`, "write GIVEN (optional), WHEN, THEN in that order"));
  const outcome = steps.filter((step, index) => index >= then && then >= 0 && (step.word === "THEN" || step.word === "AND"));
  if (then >= 0 && !outcome.some((step) => LITERAL.test(step.text))) found.push(fail("B3", `${where}: THEN has no observable literal`, "name an output, exit code, number or quoted text in backticks"));
  if (!combined) return { found, verifies: [] };
  const verifies = steps.filter((step) => step.word === "VERIFY");
  if (verifies.length === 0) found.push(fail("C1", `${where} has no VERIFY line`, "add - VERIFY: `command` -> EXPECTED or manual(visual|external|judgement) why"));
  for (const verify of verifies) {
    const command = COMMAND_FORM.exec(verify.text);
    if (command === null && !MANUAL_FORM.test(verify.text)) found.push(fail("C2", `${where}: VERIFY line does not match the grammar`, "use `command` -> EXPECTED or manual(visual|external|judgement) why"));
    else if (command !== null && !RUNNERS.includes(runnerOf(command[1]))) found.push(fail("C6", `${where}: runner "${clip(runnerOf(command[1]), 30)}" is not allowed`, `start the command with one of ${RUNNERS.join(", ")}`));
  }
  return { found, verifies };
}

export function scenarioFindings(acceptance, { kind, exempt, combined }) {
  const all = acceptance.scenarios;
  const unchanged = all.filter((scenario) => /^unchanged\b/i.test(scenario.title));
  const others = all.filter((scenario) => !unchanged.includes(scenario));
  const found = [];
  if (others.length === 0 || others.length > MAX_SCENARIOS) found.push(fail("AC003", `${others.length} scenarios besides Unchanged; the form needs 1 to ${MAX_SCENARIOS}`, `keep at most ${MAX_SCENARIOS} WHEN/THEN scenarios plus one Unchanged`));
  if (!exempt && unchanged.length !== 1) found.push(fail("AC004", `${unchanged.length} Unchanged scenarios; it needs exactly one`, "add one scenario titled Unchanged that stays green on base"));
  const slugs = new Set();
  let manual = 0;
  for (const scenario of all) {
    const slug = slugOf(scenario.title);
    if (slug === "" || slugs.has(slug)) found.push(fail("B1", `scenario title "${clip(scenario.title, 40)}" is empty or repeated`, "give every scenario a unique title"));
    slugs.add(slug);
    const checked = scenarioProblems(scenario, { combined });
    found.push(...checked.found);
    const isManual = checked.verifies.some((verify) => MANUAL_FORM.test(verify.text));
    if (isManual) manual += 1;
    if (isManual && unchanged.includes(scenario)) found.push(fail("C4", "the Unchanged scenario cannot use manual(...)", "give the Unchanged scenario a command that is green on base"));
  }
  if (combined && all.length > 0 && manual / all.length > MAX_MANUAL_RATIO) found.push(fail("C4", `${manual} of ${all.length} scenarios are manual; at most a third may be`, "replace manual(...) lines with commands where a check can observe the result"));
  if (kind === "bug" && !all.some((scenario) => /red on base/.test(scenario.lines.join("\n")))) found.push(fail("AC005", "a bug needs a check that is red on base", "add a VERIFY line whose expected result says red on base"));
  if (!all.some((scenario) => FAILURE_WORDS.test(scenario.lines.join("\n")))) found.push(warn("B5", "no scenario covers a failure path", "add a scenario for an error, refusal or non-zero exit"));
  return found;
}
