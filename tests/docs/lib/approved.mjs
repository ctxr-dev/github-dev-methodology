import { readText } from "./files.mjs";
import { quotedSegments } from "./text.mjs";

export const APPROVED = "tests/fixtures/copy/approved.md";
export const CONTRIBUTE_IDS = Object.freeze(["CT-REPORT", "CT-DUPLICATE", "CT-FIX-OR-ISSUE", "CT-OWN-COPY", "CT-SEND", "CT-CLOSED"]);

export function approvedItem(root, id) {
  const lines = readText(root, APPROVED).split("\n");
  const start = lines.findIndex((line) => line.startsWith(`## ${id} - `));
  if (start === -1) throw new Error(`the approved copy has no item ${id}`);
  const rest = lines.slice(start + 1);
  const open = rest.findIndex((line) => line.startsWith("```"));
  const close = rest.findIndex((line, index) => index > open && line.startsWith("```"));
  return rest.slice(open + 1, close).join("\n");
}

export function approvedQuotes(root, id, which = "all") {
  const quotes = quotedSegments(approvedItem(root, id));
  return which === "all" ? quotes : which.map((index) => quotes[index]);
}

export const contributeTexts = (root) => CONTRIBUTE_IDS.map((id) => ({ id, text: approvedItem(root, id).trim() }));
