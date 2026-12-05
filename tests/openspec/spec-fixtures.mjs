export const PURPOSE = "Guards that fail on text that the archive would silently drop from the main specs.";

const SCENARIO = [
  "#### Scenario: It works",
  "- **GIVEN** a state",
  "- **WHEN** it runs",
  "- **THEN** it holds",
  "",
].join("\n");

export function requirementText(name, { decisions = ["D001"], body = "The system SHALL hold." } = {}) {
  const decisionLine = decisions.length > 0 ? `**Decisions**: ${decisions.join(", ")}\n` : "";
  return `### Requirement: ${name}\n${body}\n${decisionLine}\n${SCENARIO}`;
}

export function mainSpecText(requirements, purpose = PURPOSE) {
  return `# Spec\n\n## Purpose\n${purpose}\n\n## Requirements\n\n${requirements.join("\n")}`;
}

function section(title, requirements) {
  return requirements.length > 0 ? `## ${title} Requirements\n\n${requirements.join("\n")}\n` : "";
}

export function deltaText({ purpose, added = [], modified = [], removed = [] }) {
  const lead = purpose === undefined ? "" : `## Purpose\n${purpose}\n\n`;
  const removedText = removed.length > 0
    ? `## REMOVED Requirements\n\n${removed.map((name) => `### Requirement: ${name}\n**Reason**: gone\n`).join("\n")}`
    : "";
  return `${lead}${section("ADDED", added)}${section("MODIFIED", modified)}${removedText}`;
}

export const mainSpecPath = (capability) => `openspec/specs/${capability}/spec.md`;
export const deltaPath = (change, capability) => `openspec/changes/${change}/specs/${capability}/spec.md`;
export const archivedDeltaPath = (change, capability) =>
  `openspec/changes/archive/2026-11-30-${change}/specs/${capability}/spec.md`;

export function ledgerRow({ id, status = "active", by = [], text = "A decision.", pointer }) {
  const superseded = by.length > 0 ? ` (superseded by ${by.join(", ")})` : "";
  const clause = pointer === undefined ? "" : `  - **v2.1 (§17):** ${pointer}\n`;
  return `- **${id}** \`${status}\`${superseded} ${text}\n  - source: v2-decisions.md\n${clause}`;
}

function dedupeRows(rows) {
  const seen = new Set();
  const unique = [];
  for (const row of rows) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    unique.push(row);
  }
  return unique;
}

function indexHeader(unique) {
  const count = (status) => unique.filter((row) => row.status === status).length;
  const readings = count("plan-reading");
  return `The ledger holds ${unique.length} rows: ${unique.length - readings} decisions `
    + `(${count("active")} active, ${count("history")} history, ${count("deferred")} deferred) and ${readings} plan readings.`;
}

function indexRow(file, unique) {
  const fileName = file.slice("docs/decisions/".length);
  const area = fileName.replace(/\.md$/, "").replace(/-\d+$/, "");
  const ids = unique.map((row) => Number(row.id.slice(1)));
  const pad = (n) => `D${String(n).padStart(3, "0")}`;
  const count = (status) => unique.filter((row) => row.status === status).length;
  return `|${area}|[${fileName}](decisions/${fileName})|${pad(Math.min(...ids))} to ${pad(Math.max(...ids))}|`
    + `${unique.length}|${count("active")}|${count("history")}|${count("deferred")}|${count("plan-reading")}|`;
}

export function ledgerFiles(rows, file = "docs/decisions/process.md") {
  const unique = dedupeRows(rows);
  const index = `# Decisions\n\n${indexHeader(unique)}\n\n`
    + `|Area|File|ID range|Rows|Active|History|Deferred|Readings|\n|---|---|---|---|---|---|---|---|\n${indexRow(file, unique)}\n`;
  return {
    "docs/decisions.md": index,
    [file]: `## Process\n\n${rows.map(ledgerRow).join("")}`,
  };
}
