const RUN = "e2e/run.mjs";
const RUN_TEST = "tests/e2e/run.test.mjs";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

const NUMBERS = killer(RUN_TEST, "a missing, repeated or out-of-range scenario number is a problem");
const FAILING = killer(RUN_TEST, "a failing scenario fails the runner and the passing one beside it does not hide it");
const EMPTY_FOLDER = killer(RUN_TEST, "a folder with no scenario fails, because a pass that checked nothing is no pass");
const ONLY_MISSING = killer(RUN_TEST, "--only names a scenario that has no file");
const JUNIT = killer(RUN_TEST, "under the gate the junit report counts each scenario test, and a failure shows in it");

const NO_FILE = "    if (own.length === 0) problems.push(`scenario ${number} has no file`);\n";
const TWO_FILES = "    if (own.length > 1) problems.push(`scenario ${number} has ${own.length} files: ${own.map((scenario) => scenario.name).join(\", \")}`);\n";
const OUT_OF_RANGE = "  for (const scenario of found.filter(({ number }) => number < 1 || number > expected)) problems.push(`${scenario.name} is not numbered 1 to ${expected}`);\n";
const NO_SCENARIO = "found.length === 0 ? [`${dir} holds no scenario`] : []";
const ONLY_CHECK = "  if (parsed.only !== null && chosen.length !== parsed.only.length) problems.push(`--only names a scenario that has no file: ${parsed.only.join(\", \")}`);\n";
const EXIT_MAP = "  return result.status === 0 ? EXIT.ok : EXIT.failed;";
const CONTEXT_FILTER = "  return Object.fromEntries(Object.entries(env).filter(([key]) => key !== \"NODE_TEST_CONTEXT\"));";
const ARGUMENT = '    else if (argv[index] === "--only" && value !== undefined) parsed.only = value.split(",").map(Number);';

export const rows = [
  { id: "m230-a-missing-scenario-is-no-problem", mutant: "M230", defect: "the completeness check lets a scenario number with no file pass", killedBy: [NUMBERS], edits: [swap(RUN, NO_FILE, "")] },
  { id: "m230-a-repeated-scenario-is-no-problem", mutant: "M230", defect: "the completeness check lets a scenario number with two files pass", killedBy: [NUMBERS], edits: [swap(RUN, TWO_FILES, "")] },
  { id: "m230-an-out-of-range-scenario-is-no-problem", mutant: "M230", defect: "the completeness check lets a scenario file outside 1 to 15 pass", killedBy: [NUMBERS], edits: [swap(RUN, OUT_OF_RANGE, "")] },
  { id: "m230-an-empty-folder-passes", mutant: "M230", defect: "the runner passes a folder that holds no scenario, so a pass that checked nothing counts", killedBy: [EMPTY_FOLDER], edits: [swap(RUN, NO_SCENARIO, "[]")] },
  { id: "m231-a-failing-scenario-exits-zero", mutant: "M231", defect: "the runner exits 0 when a scenario failed", killedBy: [FAILING, JUNIT], edits: [swap(RUN, EXIT_MAP, "  return EXIT.ok;")] },
  { id: "m231-the-test-context-reaches-the-scenarios", mutant: "M231", defect: "the runner leaves NODE_TEST_CONTEXT in the environment of the scenario run, so a nested run reports to its parent and not to the gate", killedBy: [FAILING, JUNIT], edits: [swap(RUN, CONTEXT_FILTER, "  return env;")] },
  { id: "m232-an-unknown-only-number-is-accepted", mutant: "M232", defect: "--only accepts a scenario number that has no file", killedBy: [ONLY_MISSING], edits: [swap(RUN, ONLY_CHECK, "")] },
  { id: "m232-only-is-ignored", mutant: "M232", defect: "--only no longer parses its list of numbers", killedBy: [ONLY_MISSING], edits: [swap(RUN, ARGUMENT, '    else if (argv[index] === "--only" && value !== undefined) parsed.only = [];')] },
];
