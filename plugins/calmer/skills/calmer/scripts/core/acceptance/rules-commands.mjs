import { MAX_COMMAND_ITEMS, RUNNERS, clip, fail } from "./finding.mjs";

const ITEM = /^[-*]\s+\[[ xX]\]\s+(UNCHANGED:\s+)?`([^`\n]+)`\s+->\s+(\S.*)$/;
const CHECKBOX = /^\s*[-*]\s+\[[ xX]\]/;
const CHAINED = /&&|\|\||;/;

export const runnerOf = (span) => span.trim().split(/\s+/)[0];

export function commandFindings(acceptance, { kind, exempt }) {
  const items = acceptance.lines.filter((line) => CHECKBOX.test(line));
  const found = [];
  if (items.length === 0 || items.length > MAX_COMMAND_ITEMS) found.push(fail("AC003", `Acceptance has ${items.length} items; commands need 1 to ${MAX_COMMAND_ITEMS}`, `keep between 1 and ${MAX_COMMAND_ITEMS} checkbox items`));
  let unchanged = 0;
  for (const line of items) {
    const match = ITEM.exec(line.trim());
    if (match === null) {
      found.push(fail("A1", `item does not match the grammar: ${clip(line.trim())}`, "write - [ ] `command` -> EXPECTED RESULT"));
      continue;
    }
    if (CHAINED.test(match[2])) found.push(fail("A2", `one command per line: ${clip(match[2])}`, "split the chained command into separate items"));
    if (match[1] !== undefined) {
      unchanged += 1;
      if (!/green on base/.test(match[3])) found.push(fail("A3", "the UNCHANGED item must say green on base", "end the UNCHANGED item with: green on base"));
    }
    if (!RUNNERS.includes(runnerOf(match[2]))) found.push(fail("A4", `runner "${clip(runnerOf(match[2]), 30)}" is not allowed`, `start the command with one of ${RUNNERS.join(", ")}`));
  }
  if (!exempt && unchanged !== 1) found.push(fail("AC004", `Acceptance has ${unchanged} UNCHANGED items; it needs exactly one`, "add one - [ ] UNCHANGED: `command` -> green on base item"));
  if (kind === "bug" && !items.some((line) => /red on base/.test(line))) found.push(fail("AC005", "a bug needs a check that is red on base", "add a command whose expected result says red on base"));
  return found;
}
