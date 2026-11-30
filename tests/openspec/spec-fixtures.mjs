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

export function ledgerFiles(rows, file = "docs/decisions/process.md") {
  return {
    "docs/decisions.md": "# Decisions\n\nThe rows live in the files below.\n",
    [file]: `## Process\n\n${rows.map(ledgerRow).join("")}`,
  };
}
