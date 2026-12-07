import assert from "node:assert/strict";
import { test } from "node:test";
import { GLOBAL_FLAGS } from "../../plugins/calmer/skills/calmer/scripts/calmer.mjs";
import { commandMetas } from "../tools/gen/surfaces.mjs";
import { SURFACES } from "./lib/surface-table.mjs";
import { REPO_ROOT } from "../seams/lib/tmp.mjs";

const FLAG = /--[a-z][a-z-]*/g;
const FORM_SEPARATOR = " | ";

const SUBCOMMAND_FLAGS = Object.freeze({ config: ["--scope"] });

const LEFT_OUT_OF_HINT = Object.freeze({
  init: ["--answers", "--apply", "--categories", "--decline", "--limit", "--menu", "--questions"],
  merge: ["--json"],
  plan: ["--dry-run"],
  doctor: ["--all"],
  split: ["--per"],
  contribute: ["--clone", "--command", "--error", "--security"],
});

const flagsOf = (text) => [...new Set(String(text ?? "").match(FLAG) ?? [])].sort();

const metas = await commandMetas(REPO_ROOT);

test("every flag a surface hint names is a flag of its command, a global flag or a flag of one of its subcommands", () => {
  for (const surface of SURFACES) {
    const accepted = new Set([...flagsOf(metas.get(surface.name)?.usage), ...Object.values(GLOBAL_FLAGS), ...(SUBCOMMAND_FLAGS[surface.name] ?? [])]);
    for (const flag of flagsOf(surface.hint)) assert.ok(accepted.has(flag), `${surface.name}: hint names ${flag}, which the command does not accept`);
  }
});

test("every form of a surface hint names only flags that one form of the usage takes together", () => {
  for (const surface of SURFACES) {
    const usageForms = String(metas.get(surface.name)?.usage ?? "").split(FORM_SEPARATOR).map(flagsOf);
    const everywhere = new Set([...Object.values(GLOBAL_FLAGS), ...(SUBCOMMAND_FLAGS[surface.name] ?? [])]);
    for (const form of surface.hint.split(FORM_SEPARATOR)) {
      const named = flagsOf(form).filter((flag) => !everywhere.has(flag));
      assert.ok(usageForms.some((taken) => named.every((flag) => taken.includes(flag))), `${surface.name}: the hint form "${form}" names flags that no form of the usage takes together`);
    }
  }
});

test("every flag in the usage of a command is in its surface hint or on the stated list of flags left out", () => {
  for (const surface of SURFACES) {
    const inHint = new Set(flagsOf(surface.hint));
    const leftOut = new Set(LEFT_OUT_OF_HINT[surface.name] ?? []);
    for (const flag of flagsOf(metas.get(surface.name)?.usage)) assert.ok(inHint.has(flag) || leftOut.has(flag), `${surface.name}: usage has ${flag}, which the hint lacks`);
  }
});

test("a flag on the left-out list is a flag of the usage and is not in the hint", () => {
  for (const [name, flags] of Object.entries(LEFT_OUT_OF_HINT)) {
    const surface = SURFACES.find((entry) => entry.name === name);
    for (const flag of flags) {
      assert.ok(flagsOf(metas.get(name)?.usage).includes(flag), `${name}: ${flag} is not in the usage`);
      assert.ok(!flagsOf(surface.hint).includes(flag), `${name}: ${flag} is in the hint`);
    }
  }
});

test("the work hint lists the confirm flag of its usage", () => {
  assert.ok(flagsOf(SURFACES.find((entry) => entry.name === "work").hint).includes("--confirm"));
});
