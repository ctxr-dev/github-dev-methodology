import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { approvedQuotes } from "./lib/approved.mjs";
import { CLIENTS, README, readText } from "./lib/files.mjs";
import { holds } from "./lib/limits.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const pages = [README, ...CLIENTS.map((client) => `docs/install/${client}.md`)];
const LINES = ["RV-885", "RV-942", "RV-886", "RV-887"];

for (const id of LINES) {
  for (const page of pages) {
    test(`${id}: ${page} holds the approved line`, () => {
      const text = readText(ROOT, page);
      for (const quote of approvedQuotes(ROOT, id, "all")) assert.equal(holds(text, quote), true, quote);
    });
  }
}

test("RV-885: a page that says only that cleanup removes leases and pins does not hold the approved line", () => {
  const [quote] = approvedQuotes(ROOT, "RV-885", [0]);
  assert.equal(holds("It removes the locked worktrees, the leases and the pins under `refs/calmer/pruned`.", quote), false);
});
