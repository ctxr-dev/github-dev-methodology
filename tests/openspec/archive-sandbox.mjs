import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ArchiveRefused } from "../tools/openspec/archive.mjs";
import { ARCHIVE_DATE, put, tempRoot } from "./chain-fixtures.mjs";

const FAKE_OPENSPEC = join(dirname(fileURLToPath(import.meta.url)), "fake-openspec.mjs");

export const T1 = new Date("2026-11-30T10:00:00.000Z");
export const T2 = new Date("2026-11-30T11:00:00.000Z");
export const T3 = new Date("2026-11-30T12:00:00.000Z");

function requirementDelta(section, name, text) {
  return [
    `## ${section} Requirements`,
    "",
    `### Requirement: ${name}`,
    text,
    "",
    "#### Scenario: It works",
    "- **GIVEN** a fixture",
    "- **WHEN** it runs",
    "- **THEN** it works",
    "",
  ].join("\n");
}

function purposeFor(capability) {
  return `## Purpose\n\nThe fixture capability ${capability} holds the requirements that the archive tests add, change and remove.\n\n`;
}

export const ALPHA_DELTA = purposeFor("alpha") + requirementDelta("ADDED", "Alpha", "The system SHALL alpha.");

export const BETA_DELTA = purposeFor("beta") + requirementDelta("ADDED", "Beta", "The system SHALL beta.");

export const modifyAlphaDelta = (text) => requirementDelta("MODIFIED", "Alpha", text);

export const AMEND_DELTA = modifyAlphaDelta("The system SHALL alpha and then rest.");

export const REMOVE_DELTA = ["## REMOVED Requirements", "", "### Requirement: Alpha", ""].join("\n");

export function git(root, ...args) {
  const result = spawnSync("git", [
    "-c", "user.name=sandbox", "-c", "user.email=sandbox@example.com", "-c", "commit.gpgsign=false",
    "-c", "core.hooksPath=/dev/null", ...args,
  ], {
    cwd: root,
    encoding: "utf8",
    env: { PATH: process.env.PATH, HOME: tmpdir(), GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" },
  });
  if (result.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${result.stderr}`);
  return result.stdout;
}

export function commitAll(root, message = "sandbox") {
  git(root, "add", "-A");
  git(root, "commit", "-q", "--allow-empty", "-m", message);
}

export function gitSandbox(label = "archive") {
  const root = tempRoot(label);
  git(root, "init", "-q", "-b", "work");
  put(root, "README.md", "sandbox\n");
  return root;
}

function readLines(log) {
  return readFileSync(log, "utf8").split("\n").filter(Boolean);
}

export function fakeOpenspec({
  version = "1.14.1", validateExit = 0, specValidateExit = 0, mode = "normal", date = ARCHIVE_DATE, breakGit = false,
} = {}) {
  const dir = mkdtempSync(join(tmpdir(), "g2-fake-bin-"));
  const log = join(dir, "calls.log");
  const config = join(dir, "config.json");
  writeFileSync(log, "");
  writeFileSync(config, JSON.stringify({ mode, date, breakGit }));
  const bin = join(dir, "openspec");
  writeFileSync(bin, [
    "#!/bin/sh",
    `echo "$@" >> "${log}"`,
    "case \"$1\" in",
    `  --version) echo "${version}" ;;`,
    `  validate) case "$*" in *"--type spec"*) exit ${specValidateExit} ;; *) exit ${validateExit} ;; esac ;;`,
    `  archive) exec node "${FAKE_OPENSPEC}" "${config}" "$@" ;;`,
    "  *) exit 64 ;;",
    "esac",
    "",
  ].join("\n"));
  chmodSync(bin, 0o755);
  return { bin, calls: () => readLines(log).map((line) => line.split(" ")) };
}

export function stubGuards({ names = ["delta-lint", "disjoint", "refs", "ledger"], failing = {} } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "g2-guards-"));
  const log = join(dir, "calls.log");
  writeFileSync(log, "");
  for (const name of names) {
    writeFileSync(join(dir, `${name}.mjs`), [
      "import { appendFileSync } from \"node:fs\";",
      `export const name = ${JSON.stringify(name)};`,
      "export async function check(context) {",
      `  appendFileSync(${JSON.stringify(log)}, JSON.stringify({ name, change: context.change, root: context.root }) + "\\n");`,
      `  return ${JSON.stringify(failing[name] ?? [])};`,
      "}",
      "",
    ].join("\n"));
  }
  return { dir, calls: () => readLines(log).map((line) => JSON.parse(line)) };
}

export function addChange(root, change, {
  deltas = { "process/alpha": ALPHA_DELTA }, tasks = "- [x] 1.1 done\n", ownership, base,
} = {}) {
  put(root, `openspec/changes/${change}/proposal.md`, `## Why\n\nThe fixture change ${change}.\n`);
  put(root, `openspec/changes/${change}/.openspec.yaml`, "schema: spec-driven\n");
  if (tasks !== undefined) put(root, `openspec/changes/${change}/tasks.md`, tasks);
  if (base !== undefined) put(root, `openspec/changes/${change}/base.json`, base);
  for (const [capability, text] of Object.entries(deltas)) put(root, `openspec/changes/${change}/specs/${capability}/spec.md`, text);
  const entry = ownership ?? { capabilities: Object.keys(deltas), prefixes: [], wave: 0, needs: [] };
  put(root, `openspec/ownership/${change}.json`, `${JSON.stringify(entry, null, 2)}\n`);
}

export function setup({ fake, guards, changes = { alpha: {} } } = {}) {
  const root = gitSandbox();
  for (const [change, options] of Object.entries(changes)) addChange(root, change, options);
  commitAll(root);
  const openspec = fakeOpenspec(fake);
  const stubs = stubGuards(guards);
  const options = (change, extra = {}) => ({
    root, change, openspecBin: openspec.bin, guardsDir: stubs.dir, now: () => T1, ...extra,
  });
  return { root, openspec, stubs, options };
}

export async function refusal(promise) {
  try {
    await promise;
  } catch (error) {
    assert.ok(error instanceof ArchiveRefused, `expected ArchiveRefused, got ${error.stack}`);
    return error.failures.join("\n");
  }
  return assert.fail("expected the archive to be refused");
}

export function readText(root, path) {
  return readFileSync(join(root, path), "utf8");
}
