import { spellings } from "./literal-lists.mjs";
import { holdsLockedToken, segmentTest } from "./raw-tokens.mjs";
import { rows as denyRows } from "./rows-deny.mjs";
import { unwrap } from "./unwrap.mjs";

const COMMAND_END = /["'`)\n;|&]/;

function commandsIn(text, patterns) {
  const found = [];
  for (const line of text.split("\n").flatMap(spellings)) {
    if (!holdsLockedToken(line, patterns)) continue;
    for (const regex of segmentTest(patterns).rows) {
      const match = regex.exec(line);
      if (match === null) continue;
      const rest = line.slice(match.index + match[0].search(/[A-Za-z]/));
      const end = rest.search(COMMAND_END);
      found.push(end < 0 ? rest : rest.slice(0, end));
    }
  }
  return found;
}

export async function scriptFileDenials(unit, context) {
  if (unit.kind !== "script-text" || unit.flavor !== "interpreter" || typeof unit.text !== "string") return [];
  const denials = [];
  for (const command of commandsIn(unit.text, context.patterns)) {
    const { units } = unwrap(command, { cwd: context.cwd, ...context.ports });
    const prepared = { ...context, units };
    for (const part of units) {
      for (const row of denyRows) {
        const result = await row.match(part, prepared);
        if (result !== null && result !== undefined && result.decision === "deny") denials.push({ ...result, unit: unit.id });
      }
    }
  }
  return denials;
}
