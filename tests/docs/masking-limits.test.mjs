import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { limitLines, maskingLines } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/limits.mjs";
import { doctorWorld } from "../doctor/lib/world.mjs";
import { approvedQuotes } from "./lib/approved.mjs";
import { README, readText } from "./lib/files.mjs";
import { holds } from "./lib/limits.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const readme = readText(ROOT, README);
const quote = (id) => approvedQuotes(ROOT, id, [0])[0];
const doctorDetails = (t, names) => limitLines(doctorWorld(t, { names }).ports)[0].details;
const stated = (details, text) => details.some((detail) => holds(detail, text));
const noResultHook = { id: "claude", facts: { resultEvent: null } };

test("RV-800: the output of a failed call is not masked on Claude Code, in the README and in doctor on a machine with Claude Code only", (t) => {
  assert.equal(holds(readme, quote("RV-800")), true);
  assert.equal(stated(doctorDetails(t, ["claude"]), quote("RV-800")), true);
  assert.equal(stated(doctorDetails(t, ["omp"]), quote("RV-800")), false);
});

test("RV-801: the output of a failed call is not masked on Codex, in the README and in doctor on a machine with Codex only", (t) => {
  assert.equal(holds(readme, quote("RV-801")), true);
  assert.equal(stated(doctorDetails(t, ["codex"]), quote("RV-801")), true);
  assert.equal(stated(doctorDetails(t, ["claude", "omp"]), quote("RV-801")), false);
});

test("RV-802: the README says that Codex hooks mask no result", () => {
  assert.equal(holds(readme, quote("RV-802")), true);
});

test("RV-803: doctor says that Codex ignores a replaced result and names no other client in that line", (t) => {
  assert.equal(stated(doctorDetails(t, ["codex"]), quote("RV-803")), true);
  assert.equal(stated(doctorDetails(t, ["claude", "omp"]), quote("RV-803")), false);
});

test("RV-990: a token that another byte than a terminal escape sequence splits is not masked, in the README and in doctor on every client", (t) => {
  assert.equal(holds(readme, quote("RV-990")), true);
  for (const names of [undefined, ["claude"], ["omp"], ["codex"]]) assert.equal(stated(doctorDetails(t, names), quote("RV-990")), true, String(names));
});

test("RV-804: doctor says that a client with no result hook masks no result", () => {
  const text = quote("RV-804").replace("{client}", "Claude");
  assert.equal(stated(maskingLines([noResultHook]), text), true);
});

test("a README and a doctor that drop the statements fail the checks above", (t) => {
  assert.equal(holds("", quote("RV-800")), false);
  assert.equal(stated([], quote("RV-803")), false);
  assert.equal(stated(maskingLines([]), quote("RV-801")), false);
});
