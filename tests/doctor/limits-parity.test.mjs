import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { limitLines } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/limits.mjs";
import { hooksLines } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/hooks.mjs";
import { doctorWorld } from "./lib/world.mjs";

const README_PATH = new URL("../../README.md", import.meta.url);
const SECTION = "## The honest limit";
const ALL_CLIENTS = Object.freeze(["claude", "codex", "omp"]);
const ONE_CLIENT_EACH = Object.freeze([["claude"], ["codex"], ["omp"]]);

const normalize = (text) => text
  .replace(/\[([^\]]+)\]\([^)\s]+\)/g, "$1")
  .replace(/`/g, "")
  .replace(/\s+/g, " ")
  .trim()
  .replace(/\.$/, "");

const readmeLimitBullets = () => {
  const lines = readFileSync(README_PATH, "utf8").split("\n");
  const start = lines.indexOf(SECTION);
  if (start === -1) return [];
  const end = lines.findIndex((line, index) => index > start && line.startsWith("## "));
  return lines.slice(start + 1, end === -1 ? lines.length : end).filter((line) => line.startsWith("- ")).map((line) => line.slice(2));
};

const doctorLines = (t, names) => limitLines(doctorWorld(t, { names }).ports)[0].details;
const short = (line) => (line.length > 120 ? `${line.slice(0, 117)}...` : line);
const withoutMatch = (lines, others) => {
  const held = new Set(others.map(normalize));
  return lines.filter((line) => !held.has(normalize(line))).map(short);
};

test("the README limits section holds bullets and no two of them are the same line", () => {
  const bullets = readmeLimitBullets();
  assert.ok(bullets.length > 0, `${SECTION} has no bullets`);
  assert.equal(new Set(bullets.map(normalize)).size, bullets.length);
});

test("every README limit bullet is a doctor limit line in the same words on a machine with every client", (t) => {
  assert.deepEqual(withoutMatch(readmeLimitBullets(), doctorLines(t, ALL_CLIENTS)), []);
});

test("every doctor limit line is a README limit bullet in the same words on a machine with every client", (t) => {
  const lines = doctorLines(t, ALL_CLIENTS);
  assert.equal(new Set(lines.map(normalize)).size, lines.length);
  assert.deepEqual(withoutMatch(lines, readmeLimitBullets()), []);
});

for (const names of ONE_CLIENT_EACH) {
  test(`every doctor limit line is a README limit bullet in the same words on a machine with ${names[0]} only`, (t) => {
    assert.deepEqual(withoutMatch(doctorLines(t, names), readmeLimitBullets()), []);
  });
}

test("the advice of a red Codex canary holds the README bullet on the trust record character for character", (t) => {
  const bullet = readmeLimitBullets().find((line) => line.startsWith("Codex skips a hook that has no trust record"));
  assert.ok(bullet, "the README has a limit bullet on a hook that has no trust record");
  const [line] = hooksLines(doctorWorld(t, { ancestor: "codex" }).ports);
  assert.ok(line.message.includes(bullet), `the advice does not hold the README bullet: ${short(line.message)}`);
});
