import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { TERMINAL_LINE, capReason } from "../../../plugins/calmer/skills/calmer/scripts/core/authority/reason-text.mjs";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "fixtures", "copy", "approved.md");

export function copyItem(id) {
  const source = readFileSync(FIXTURE, "utf8");
  const start = source.split("\n").findIndex((line) => line.startsWith(`## ${id} - `));
  if (start < 0) throw new Error(`the approved copy has no item ${id}`);
  const lines = source.split("\n").slice(start + 1);
  const open = lines.findIndex((line) => line.startsWith("```"));
  const close = lines.findIndex((line, index) => index > open && line.startsWith("```"));
  return lines.slice(open + 1, close).join("\n");
}

export function quotedSentences(id) {
  const quoted = /: "([^"]+)"/.exec(copyItem(id));
  if (quoted === null) throw new Error(`the approved copy item ${id} quotes no reason`);
  return quoted[1];
}

export function reasonOfCopy(id, rule) {
  const body = quotedSentences(id).replace(/ If you really want[^.]*\.$/, "");
  return capReason(`${rule}: ${body} ${TERMINAL_LINE}.`);
}
