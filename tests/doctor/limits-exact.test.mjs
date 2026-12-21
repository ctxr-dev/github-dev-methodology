import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { limitLines } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/limits.mjs";
import { doctorWorld } from "./lib/world.mjs";

const README_PATH = new URL("../../README.md", import.meta.url);
const SECTION = "## The honest limit";
const ALL_CLIENTS = Object.freeze(["claude", "codex", "omp"]);
const BULLETS_STILL_IN_OTHER_MARKUP = 38;
const LINK_SYNTAX = /\[[^\]]+\]\([^)\s]+\)/;

const readmeBullets = () => {
  const lines = readFileSync(README_PATH, "utf8").split("\n");
  const start = lines.indexOf(SECTION);
  assert.notEqual(start, -1, `README has no section ${SECTION}`);
  const end = lines.findIndex((line, index) => index > start && line.startsWith("## "));
  return lines.slice(start + 1, end === -1 ? lines.length : end).filter((line) => line.startsWith("- ")).map((line) => line.slice(2));
};

const doctorLines = (t) => limitLines(doctorWorld(t, { names: ALL_CLIENTS }).ports)[0].details;

test("a README limit bullet is a doctor limit line character for character, backticks, link syntax and final period included, apart from the bullets that were written in other markup before this test", (t) => {
  const lines = doctorLines(t);
  const inexact = readmeBullets().filter((bullet) => !lines.includes(bullet));
  assert.ok(
    inexact.length <= BULLETS_STILL_IN_OTHER_MARKUP,
    `${inexact.length} README limit bullets differ from every doctor line in a character, and at most ${BULLETS_STILL_IN_OTHER_MARKUP} may: write a new or changed limit sentence in the same characters in the README and in doctor, and lower the count when a sentence is made exact`,
  );
});

test("a README limit bullet holds no link syntax, so the parity test has no link target to ignore", () => {
  assert.deepEqual(readmeBullets().filter((bullet) => LINK_SYNTAX.test(bullet)).map((bullet) => bullet.slice(0, 80)), []);
});
