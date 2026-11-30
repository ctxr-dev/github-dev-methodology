import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  buildReceipt, changeDigests, listSpecDigests, writeReceipt,
} from "../tools/openspec/guards/receipts.mjs";

export const ARCHIVE_DATE = "2026-11-30";

export function tempRoot(label = "chain") {
  const root = mkdtempSync(join(tmpdir(), `g2-${label}-`));
  mkdirSync(join(root, "openspec", "specs"), { recursive: true });
  mkdirSync(join(root, "openspec", "changes", "archive"), { recursive: true });
  return root;
}

export function put(root, relativePath, text) {
  const path = join(root, relativePath);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

export function mainSpecPath(capability) {
  return `openspec/specs/${capability}/spec.md`;
}

export function archivedDir(change, date = ARCHIVE_DATE) {
  return `openspec/changes/archive/${date}-${change}`;
}

export function specText(capability, requirements) {
  const blocks = Object.entries(requirements).map(([name, body]) => `### Requirement: ${name}\n${body}\n`);
  return `# ${capability} Specification\n\n## Purpose\nThe fixture capability ${capability}.\n\n## Requirements\n\n${blocks.join("\n")}`;
}

export function deltaText(sections) {
  return Object.entries(sections)
    .map(([section, requirements]) => {
      const blocks = Object.entries(requirements).map(([name, body]) => `### Requirement: ${name}\n${body}\n`);
      return `## ${section} Requirements\n\n${blocks.join("\n")}`;
    })
    .join("\n");
}

export function simulateArchive(root, {
  change, time, deltas = {}, specs = {}, date = ARCHIVE_DATE, base, checks = ["delta-lint", "validate"], openspec = "1.14.1",
}) {
  const specsBefore = listSpecDigests(root);
  const dir = archivedDir(change, date);
  for (const [capability, text] of Object.entries(deltas)) put(root, `${dir}/specs/${capability}/spec.md`, text);
  if (base !== undefined) put(root, `${dir}/base.json`, base);
  for (const [capability, text] of Object.entries(specs)) put(root, mainSpecPath(capability), text);
  const specsAfter = listSpecDigests(root);
  const receipt = buildReceipt({
    change, openspec, time, checks, ...changeDigests(join(root, dir)), specsBefore, specsAfter,
  });
  writeReceipt(root, receipt);
  return receipt;
}
