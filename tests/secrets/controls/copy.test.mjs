import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fill, readCopy } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/status.mjs";
import { DATA_DIR, ROOT } from "./helpers.mjs";

const APPROVED = readFileSync(join(ROOT, "tests", "fixtures", "copy", "approved.md"), "utf8").split("\n");
const TEXTS = readCopy(DATA_DIR);
const APPROVED_IN_REVIEW = ["staleData", "refuseUnderClient", "unresolvedCarrier", "hiddenPush", "decidingField", "scanOtherEpoch", "scanUnreadable", "pushSubmodule", "carrierOutside"];

function approved(id) {
  const start = APPROVED.findIndex((line) => line.startsWith(`## ${id} - `));
  const open = APPROVED.findIndex((line, index) => index > start && /^`{3,}\s*$/.test(line));
  const close = APPROVED.findIndex((line, index) => index > open && line === APPROVED[open]);
  return APPROVED.slice(open + 1, close).join("\n");
}

test("the masker copy texts equal the approved fixture", () => {
  const checks = [
    ["SM-DENY", fill(TEXTS.deny, { target: "GitHub pull request comment", label: "a GitHub token starting with `ghp_`", length: 40, line: 3, masked: "ghp_****...(40)" })],
    ["SM-ASK", fill(TEXTS.ask, { name: "API_TOKEN", length: 32, line: 12 })],
    ["SM-CODEX", fill(TEXTS.codex, { id: "7f3a" })],
    ["SM-CANNOT-CHECK", TEXTS.cannotCheck],
    ["RV-244", TEXTS.pushTooLarge],
    ["RV-245", TEXTS.pushBinaryMerge],
    ["RV-246", TEXTS.pushUnreadable],
    ["RV-260", fill(TEXTS.unknownShapes, { counts: "3 on claude, 1 on omp" })],
    ["SM-YES", fill(TEXTS.yes, { name: "POSTGRES_PASSWORD", length: 8, file: "docker-compose.dev.yml", repo: "acme/shop", days: 30 })],
  ];
  for (const [id, text] of checks) assert.equal(text, approved(id), id);
});

test("the quoted notices and scan lines appear in their approved items", () => {
  const quoted = [
    ["17", fill(TEXTS.cutNotice, { mb: "N" })],
    ["17", fill(TEXTS.tooLargeNotice, { mb: "N" })],
    ["23", TEXTS.blockNotSaved],
    ["25", fill(TEXTS.scanClean, { count: "N" })],
    ["25", TEXTS.scanNotSaved],
    ["25", TEXTS.scanHelp],
    ["28", TEXTS.scanUnknownId],
    ["28", TEXTS.scanOtherRepo],
    ["42", TEXTS.tooLargeReason],
  ];
  for (const [id, text] of quoted) assert.ok(approved(id).includes(text), `${id}: ${text}`);
});

test("the texts of the copy review stand word for word in the approved fixture", () => {
  const fixture = APPROVED.join("\n");
  for (const key of APPROVED_IN_REVIEW) assert.ok(fixture.includes(TEXTS[key]), key);
});

test("every copy text has an approved wording", () => {
  assert.equal(Object.keys(TEXTS).length, 15 + APPROVED_IN_REVIEW.length + 3);
});
