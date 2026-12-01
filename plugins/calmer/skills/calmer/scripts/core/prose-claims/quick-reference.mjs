import { codeLines } from "./code-lines.mjs";

const HEADING = /^##\s+Quick reference\s*$/;
const NEXT_HEADING = /^##\s/;
const COMMAND_SPAN = /^(?:node\s+\S*calmer\.mjs|calmer)\s+(.+)$/;

export function quickReferenceForms(text) {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => HEADING.test(line));
  if (start === -1) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => NEXT_HEADING.test(line));
  const section = (end === -1 ? rest : rest.slice(0, end)).join("\n");
  return codeLines(section).flatMap((span) => {
    const found = COMMAND_SPAN.exec(span.trim());
    return found === null ? [] : [found[1].trim()];
  });
}

export function quickReferenceProblems(text, { everyday, maintenance }) {
  const listed = quickReferenceForms(text);
  if (listed === null) return ["has no Quick reference section"];
  const missing = everyday.filter((form) => !listed.some((line) => line.startsWith(form))).map((form) => `the quick reference does not list calmer ${form}`);
  const extra = maintenance.filter((form) => listed.some((line) => line.startsWith(form))).map((form) => `the quick reference lists the maintenance command calmer ${form}`);
  return [...missing, ...extra];
}
