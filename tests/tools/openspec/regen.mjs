import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runMain } from "../gate/cli.mjs";
import { lockedBinary } from "./lib/locked-tools.mjs";

export const TOOLS = "claude,codex,oh-my-pi";
export const DEFAULT_SKILLS_VERSION = "1.9.0";
const ARCHIVE_CALL = "node tests/tools/openspec/cli.mjs archive";
const ONBOARD_REPLACEMENTS = [
  [
    "Archive the change (`--yes` answers the confirmation prompts, which you cannot answer from a tool call):",
    "Archive the change (the guarded script archives only when its checks pass):",
  ],
  ['openspec archive "<name>" --yes', `${ARCHIVE_CALL} "<name>"`],
];

const FORBIDDEN = [
  "- Never run `openspec archive`, and never pass `--skip-specs` or `--no-validate`.",
  "- Never move a change folder with `mv`.",
  "- Never run `/opsx:sync` or the `openspec-sync-specs` workflow, and never edit files under `openspec/specs/` by hand.",
  "- Never work around a refusal of the script.",
];

const ARCHIVE_BODY = [
  "Archive a completed change through the guarded script.",
  "",
  "Main specs change only by archive, and the guarded script is the only archive path.",
  "",
  "**Input**: a change name. If it is omitted, infer it from the conversation; if it is still ambiguous, run `openspec list --json` and ask which active change to archive.",
  "",
  "**Steps**",
  "",
  "1. Select the change and announce: \"Using change: <name>\".",
  "",
  "2. From the repository root, run:",
  "   ```bash",
  `   ${ARCHIVE_CALL} "<name>"`,
  "   ```",
  "   Wait for it to finish. The script runs every check and archives the change and writes its receipt only when they pass.",
  "",
  "3. Report the script's output. If it exits non-zero, nothing was archived: show the message, fix what it names in the change, and run the script again.",
  "",
  "**Guardrails**",
  ...FORBIDDEN,
].join("\n");

const BULK_ARCHIVE_BODY = [
  "Archive several completed changes through the guarded script, one at a time.",
  "",
  "Main specs change only by archive, and the guarded script is the only archive path.",
  "",
  "**Input**: the change names. If they are omitted, run `openspec list --json` and ask which active changes to archive.",
  "",
  "**Steps**",
  "",
  "1. List the selected changes in archive order: a change comes after every change in its `needs` list in `openspec/ownership/<id>.json`.",
  "",
  "2. For each change in that order, run this from the repository root and wait for it before the next one:",
  "   ```bash",
  `   ${ARCHIVE_CALL} "<name>"`,
  "   ```",
  "",
  "3. After each successful archive, commit `openspec/` before the next one: the script refuses a tree with uncommitted changes under `openspec/`.",
  "",
  "4. Stop at the first non-zero exit. Report the script's message and archive nothing further.",
  "",
  "5. Summarize which changes were archived and which were refused, with the reason.",
  "",
  "**Guardrails**",
  ...FORBIDDEN,
].join("\n");

const SYNC_BODY = [
  "Main specs change only by archive.",
  "",
  "This workflow is disabled in this repository. Do not sync delta specs, do not edit files under `openspec/specs/`, and do not run `openspec archive`.",
  "",
  `Tell the user: "main specs change only by archive; archive the change with the guarded script: ${ARCHIVE_CALL} <change>". Then stop.`,
].join("\n");

const BODY_BY_WORKFLOW = {
  archive: ARCHIVE_BODY,
  "bulk-archive": BULK_ARCHIVE_BODY,
  sync: SYNC_BODY,
};

const WORKFLOW_OF_SKILL = {
  "openspec-archive-change": "archive",
  "openspec-bulk-archive-change": "bulk-archive",
  "openspec-sync-specs": "sync",
};

export function sha256(text) {
  return createHash("sha256").update(text).digest("hex");
}

function splitFrontmatter(text) {
  const end = text.startsWith("---\n") ? text.indexOf("\n---\n", 4) : -1;
  if (end === -1) throw new Error("file has no frontmatter");
  return { head: text.slice(0, end + 5), body: text.slice(end + 5) };
}

function metadataLines(head) {
  const lines = head.split("\n");
  const start = lines.indexOf("metadata:");
  if (start === -1) throw new Error("frontmatter has no metadata block");
  let end = start + 1;
  while (lines[end]?.startsWith("  ")) end += 1;
  return { lines, start, end };
}

export function hasInternalFlag(text) {
  const { head } = splitFrontmatter(text);
  const { lines, start, end } = metadataLines(head);
  return lines.slice(start + 1, end).includes("  internal: true");
}

export function markInternal(text) {
  if (hasInternalFlag(text)) return text;
  const { head, body } = splitFrontmatter(text);
  const { lines, end } = metadataLines(head);
  lines.splice(end, 0, "  internal: true");
  return lines.join("\n") + body;
}

export function generatedByOf(text) {
  const { head } = splitFrontmatter(text);
  const { lines, start, end } = metadataLines(head);
  const line = lines.slice(start + 1, end).find((l) => l.startsWith("  generatedBy:"));
  return line?.slice("  generatedBy:".length).trim().replace(/^"|"$/g, "");
}

function workflowOf(path) {
  const skill = path.match(/^\.[a-z]+\/skills\/(openspec-[a-z-]+)\/SKILL\.md$/);
  if (skill) return WORKFLOW_OF_SKILL[skill[1]];
  const command = path.match(/^\.claude\/commands\/opsx\/([a-z-]+)\.md$/)
    ?? path.match(/^\.omp\/commands\/opsx-([a-z-]+)\.md$/);
  return command && BODY_BY_WORKFLOW[command[1]] ? command[1] : undefined;
}

function replaceBody(text, body) {
  return `${splitFrontmatter(text).head}\n${body}\n`;
}

function patchOnboard(text) {
  return ONBOARD_REPLACEMENTS.reduce((patched, [from, to]) => {
    if (!patched.includes(from)) throw new Error(`onboard text to patch not found: ${from}`);
    return patched.replace(from, to);
  }, text);
}

export function patchFile(path, text) {
  let patched = text;
  const workflow = workflowOf(path);
  if (workflow) patched = replaceBody(patched, BODY_BY_WORKFLOW[workflow]);
  if (/onboard(\.md|\/SKILL\.md)$/.test(path)) patched = patchOnboard(patched);
  return path.endsWith("/SKILL.md") ? markInternal(patched) : patched;
}

export function run(bin, args, { cwd, env }) {
  const result = spawnSync(bin, args, { cwd, env, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return {
    status: result.status,
    stdout: result.stdout ?? "",
    output: `${result.stdout ?? ""}${result.stderr ?? ""}`,
    error: result.error,
  };
}

function runChecked(bin, args, options) {
  const result = run(bin, args, options);
  if (result.error) throw new Error(`cannot run ${bin}: ${result.error.message}`);
  if (result.status !== 0) throw new Error(`${bin} ${args.join(" ")} exited ${result.status}\n${result.output}`);
  return result.output;
}

export function scrubbedEnv(extra) {
  return { PATH: process.env.PATH, OPENSPEC_TELEMETRY: "0", NO_COLOR: "1", ...extra };
}

export function ambientEnv() {
  return { ...process.env, OPENSPEC_TELEMETRY: "0", NO_COLOR: "1" };
}

export function binaryVersionFailures(bin, label, expected) {
  const result = run(bin, ["--version"], { cwd: process.cwd(), env: ambientEnv() });
  if (result.error) return [`${label} binary is missing or not runnable: ${bin}`];
  const actual = result.output.trim();
  return actual === expected ? [] : [`${label} --version is ${actual}, pin.json says ${expected}`];
}

function listFiles(dir, base = dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? listFiles(path, base) : [path.slice(base.length + 1)];
  });
}

function isGeneratedPath(path) {
  return path === "openspec/config.yaml" || !path.startsWith("openspec/");
}

export function generate({ bin, profile }) {
  const scratch = mkdtempSync(join(tmpdir(), "openspec-regen-"));
  try {
    const home = join(scratch, "home");
    const config = join(scratch, "xdg");
    const project = join(scratch, "project");
    for (const dir of [home, join(config, "openspec"), project]) mkdirSync(dir, { recursive: true });
    writeFileSync(join(config, "openspec", "config.json"), profile);
    const options = { cwd: project, env: scrubbedEnv({ HOME: home, XDG_CONFIG_HOME: config }) };
    runChecked(bin, ["init", "--tools", TOOLS, "--no-animation"], options);
    const version = runChecked(bin, ["--version"], options).trim();
    const files = new Map();
    for (const path of listFiles(project).filter(isGeneratedPath).sort()) {
      files.set(path, patchFile(path, readFileSync(join(project, path), "utf8")));
    }
    return { version, files };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

export function readPin(root) {
  return JSON.parse(readFileSync(join(root, "openspec", "pin.json"), "utf8"));
}

function pinnedGeneratedBy(files) {
  const values = new Set();
  for (const [path, text] of files) if (path.endsWith("/SKILL.md")) values.add(generatedByOf(text));
  if (values.size !== 1) throw new Error(`generated skills name ${values.size} generatedBy values`);
  return [...values][0];
}

function buildPin(root, { version, files }) {
  const previous = existsSync(join(root, "openspec", "pin.json")) ? readPin(root) : {};
  const digests = Object.fromEntries([...files].map(([path, text]) => [path, sha256(text)]));
  return {
    openspec: version,
    skills: previous.skills ?? DEFAULT_SKILLS_VERSION,
    generatedBy: pinnedGeneratedBy(files),
    files: digests,
  };
}

export function profilePathOf(root) {
  return join(root, "openspec", "profile.json");
}

export function regen({ root, bin, profilePath = profilePathOf(root) }) {
  if (!existsSync(profilePath)) throw new Error(`profile not found: ${profilePath} (openspec/profile.json)`);
  const generated = generate({ bin, profile: readFileSync(profilePath, "utf8") });
  const pin = buildPin(root, generated);
  const stale = existsSync(join(root, "openspec", "pin.json")) ? Object.keys(readPin(root).files) : [];
  for (const path of stale.filter((p) => !generated.files.has(p))) rmSync(join(root, path), { force: true });
  for (const [path, text] of generated.files) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  writeFileSync(join(root, "openspec", "pin.json"), `${JSON.stringify(pin, null, 2)}\n`);
  return pin;
}

await runMain(import.meta.url, (_argv, io) => {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
  const pin = regen({ root, bin: lockedBinary(root, "openspec", io.env) });
  io.out(`regenerated ${Object.keys(pin.files).length} files with OpenSpec ${pin.openspec}\n`);
  return 0;
});
