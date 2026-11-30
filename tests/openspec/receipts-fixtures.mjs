import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  deltaText, simulateArchive, specText, tempRoot,
} from "./chain-fixtures.mjs";

export const T1 = "2026-11-30T10:00:00.000Z";
export const T2 = "2026-11-30T11:00:00.000Z";
export const T3 = "2026-11-30T12:00:00.000Z";

export const FIRST_SPEC = specText("process/alpha", { Alpha: "The system SHALL alpha." });
export const SECOND_SPEC = specText("process/alpha", { Alpha: "The system SHALL alpha twice." });
export const BETA_SPEC = specText("process/beta", { Beta: "The system SHALL beta." });
export const ALPHA_DELTA = deltaText({ ADDED: { Alpha: "The system SHALL alpha." } });
export const ALPHA_AMEND = deltaText({ MODIFIED: { Alpha: "The system SHALL alpha twice." } });

export function chainOfTwo() {
  const root = tempRoot("chain2");
  simulateArchive(root, {
    change: "first", time: T1, deltas: { "process/alpha": ALPHA_DELTA }, specs: { "process/alpha": FIRST_SPEC },
  });
  simulateArchive(root, {
    change: "second", time: T2, deltas: { "process/alpha": ALPHA_AMEND }, specs: { "process/alpha": SECOND_SPEC },
  });
  return root;
}

export function receiptFile(root, change) {
  return join(root, "openspec", "receipts", `${change}.json`);
}

export function rewriteReceipt(root, change, edit) {
  const receipt = JSON.parse(readFileSync(receiptFile(root, change), "utf8"));
  edit(receipt);
  writeFileSync(receiptFile(root, change), `${JSON.stringify(receipt, null, 2)}\n`);
}
