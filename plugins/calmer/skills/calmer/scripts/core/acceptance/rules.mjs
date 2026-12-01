import { clip, fail, warn } from "./finding.mjs";
import { TOO_LONG, hasContent, parseBody, sectionOf } from "./parse.mjs";
import { commandFindings } from "./rules-commands.mjs";
import { scenarioFindings } from "./rules-scenarios.mjs";

export const FORMS = Object.freeze(["scenarios-commands", "commands", "scenarios"]);
export const DEFAULT_FORM = "scenarios-commands";

const PLACEHOLDER = /\b(?:TODO|TBD)\b|\[NEEDS CLARIFICATION|<[^>\n]{1,40}>/;
const VAGUE = /\b(?:works|properly|correctly|gracefully|fast|appropriate|robust)\b/i;
const withoutCode = (text) => text.replace(/`[^`\n]*`/g, "");

export function effectiveForm(form, { kind, repro }) {
  const lighter = kind === "chore" || kind === "docs" || (kind === "bug" && repro === true);
  return form === "scenarios-commands" && lighter ? "commands" : form;
}

function wordingFindings(text) {
  const plain = withoutCode(text);
  const found = [];
  if (PLACEHOLDER.test(plain)) found.push(warn("AC002", `Acceptance holds an unresolved placeholder: ${clip(PLACEHOLDER.exec(plain)[0], 40)}`, "replace every TODO, TBD and <...> with the real value"));
  if (VAGUE.test(plain)) found.push(warn("AC006", `Acceptance uses vague wording: ${VAGUE.exec(plain)[0]}`, "state the observable result instead"));
  return found;
}

export function validateAcceptance({ body, kind = "feature", form = DEFAULT_FORM, lane0 = false }) {
  const parsed = parseBody(body);
  if (parsed.tooLong) return { form, findings: [fail("AC000", TOO_LONG, "shorten the body under 64 KB")] };
  if (kind === "epic") return { form, findings: [] };
  const used = effectiveForm(form, { kind, repro: sectionOf(parsed, "reproduction") !== undefined });
  const acceptance = sectionOf(parsed, "acceptance");
  const text = acceptance === undefined ? [] : [...acceptance.lines, ...acceptance.scenarios.flatMap((scenario) => scenario.lines)];
  if (acceptance === undefined || !hasContent(text)) return { form: used, findings: [fail("AC001", "the Acceptance section is missing or empty", "add an ## Acceptance section with at least one check")] };
  const exempt = lane0 || kind === "docs";
  const checks = used === "commands" ? commandFindings(acceptance, { kind, exempt }) : scenarioFindings(acceptance, { kind, exempt, combined: used === "scenarios-commands" });
  return { form: used, findings: [...checks, ...wordingFindings(text.join("\n"))] };
}
