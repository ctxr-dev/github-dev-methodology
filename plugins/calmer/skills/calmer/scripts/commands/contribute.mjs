import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { isatty } from "node:tty";
import { applySend } from "../core/contribute/apply.mjs";
import { loadTemplates } from "../core/contribute/body.mjs";
import { SECURITY_ANSWERS, runEntry } from "../core/contribute/entry.mjs";
import { evidenceBundle } from "../core/contribute/evidence.mjs";
import { manifestVersion } from "../core/contribute/facts.mjs";
import { failingInputProblem } from "../core/contribute/failing-input.mjs";
import { driftSource } from "../core/contribute/from-drift.mjs";
import { cloneHistory } from "../core/contribute/history.mjs";
import { checkContribution, contributePreview, previewDrift, readSendPreview, sendPreviewLines } from "../core/contribute/preview.mjs";
import { accountOf, checkPrivateStrings, privateStringsReason } from "../core/contribute/private-strings.mjs";
import { UPSTREAM, cloneDir } from "../core/contribute/record.mjs";
import { previewSend } from "../core/contribute/send.mjs";
import { startContribution } from "../core/contribute/start.mjs";
import { readText } from "../core/contribute/text.mjs";
import { loadRows } from "../core/drift/contracts.mjs";
import { loadCopy } from "../core/drift/copy.mjs";
import { EXIT, currentMasker } from "../core/output.mjs";
import { removeProofTree } from "../core/fs-atomic.mjs";
import { assertSendable } from "../core/secrets/index.mjs";
import { parseArgs, usageFailure } from "../core/worktrees/command.mjs";
import { createGit } from "../core/worktrees/git.mjs";
import { createKit } from "../core/worktrees/kit.mjs";
import { runtimeOf } from "../core/worktrees/runtime.mjs";

const USAGE = "calmer contribute [--from-drift <id>] [--distinct <n>] [--security no|yes|unsure] [--command <command>] [--error <first error line>] | start [<key>] [--clone <path>] [--from-drift <id>] | send [--issue-only] --text-file <file> [<key>] | send --apply <preview-id>";
export const meta = { description: "guide a fix or an issue for Calmer itself back to its project, with a preview at every public step", surfaces: ["claude", "omp", "codex"], needs: [], usage: USAGE, canary: { args: ["--bogus"] } };

const SKILL = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const ASSETS = join(SKILL, "assets");
const MANIFEST = join(SKILL, "..", "..", ".claude-plugin", "plugin.json");
const KEY = /^(?:FIX-[1-9][0-9]*|[1-9][0-9]*)$/;
const APPLY_FORM = "calmer: write it as `calmer contribute send --apply <id>`";
const NO_DRIFT = Object.freeze({ kind: "defect", driftId: null, drift: null, failing: null });

const usage = (...lines) => usageFailure(...lines, `usage: ${USAGE}`);
const refusal = (...lines) => ({ exit: EXIT.error, lines, errors: lines.map((message) => ({ message })) });

const askLine = (output) => async (text) => {
  await output.line(text);
  return new Promise((resolveLine) => {
    const reader = createInterface({ input: process.stdin });
    reader.once("line", (answer) => {
      resolveLine(answer);
      reader.close();
    });
    reader.once("close", () => resolveLine(""));
  });
};

const CHECKS = Object.freeze({ checkPrivateStrings, privateStringsReason, checkContribution, contributePreview, readSendPreview, previewDrift, sendPreviewLines });

const hiddenNames = (kit) => String(kit.repository?.id ?? "").split("/").slice(1).filter((name) => name !== "");

async function dependencies(ctx) {
  const built = runtimeOf(ctx);
  if (built.failure !== undefined) return { failure: built.failure };
  const { runtime } = built;
  const kit = createKit(runtime);
  const git = createGit({ exec: runtime.exec });
  const who = ctx.who ?? accountOf();
  const clone = cloneDir(runtime.home);
  return {
    deps: {
      home: runtime.home, accountHome: runtime.accountHome, atomic: runtime.atomic, exec: runtime.exec, git, env: runtime.env, session: runtime.session, fsType: runtime.fsType, now: runtime.now,
      masker: runtime.masker ?? currentMasker(), assertSendable: ctx.assertSendable ?? assertSendable, who, hide: ctx.hide ?? hiddenNames(kit),
      upstream: ctx.upstream, installed: ctx.installed ?? manifestVersion(MANIFEST), manifestPath: MANIFEST, client: ctx.client ?? null,
      checks: ctx.checks ?? CHECKS, templates: loadTemplates(join(ASSETS, "contribute")), copy: loadCopy(join(ASSETS, "contribute")),
      nodeTest: runtime.exec.nodeTest, removeTree: (path) => removeProofTree(runtime.home, path),
      kit, ports: { home: runtime.home, exec: runtime.exec, env: runtime.env, who, sessionRoot: kit.repository?.root ?? null, upstream: UPSTREAM },
      isTerminal: ctx.isTerminal ?? (isatty(0) && isatty(1)), prompt: ctx.prompt ?? askLine(ctx.output),
      history: existsSync(clone) ? cloneHistory({ git, path: clone }) : null,
    },
  };
}

function distinctOf(raw) {
  if (raw === undefined) return { values: [] };
  const values = raw.split(",").map((part) => Number(part));
  return values.every((value) => Number.isInteger(value) && value > 0) ? { values } : { problem: `calmer: --distinct takes numbers like 12 or 12,15, not "${raw}"` };
}

const failingOf = (options) => (options.command === undefined && options.error === undefined ? null : { command: options.command ?? null, output: options.error ?? "" });

function sourceOf(options, deps, ctx) {
  const id = options["from-drift"];
  return id === undefined ? { ok: true, source: { ...NO_DRIFT, failing: failingOf(options) } } : driftSource({ home: deps.home, id, rows: loadRows(join(ASSETS, "contracts")), read: ctx.read });
}

async function entry({ options }, deps, ctx) {
  if (options.security !== undefined && !SECURITY_ANSWERS.includes(options.security)) return usage(`calmer: --security takes ${SECURITY_ANSWERS.join(", ")}`);
  const distinct = distinctOf(options.distinct);
  if (distinct.problem !== undefined) return usage(distinct.problem);
  if (options["from-drift"] !== undefined && (options.command !== undefined || options.error !== undefined)) return usage("calmer: --command and --error describe a fix with no drift group, so they cannot go with --from-drift");
  const tooLong = failingInputProblem({ command: options.command, error: options.error });
  if (tooLong !== null) return usage(tooLong);
  const found = sourceOf(options, deps, ctx);
  if (!found.ok) return refusal(found.reason);
  const bundle = evidenceBundle({ deps, source: found.source });
  return runEntry({ deps, bundle, driftId: found.source.driftId, answers: { security: options.security, distinct: distinct.values } });
}

async function start({ options, positional }, deps, ctx) {
  const key = positional[0] ?? null;
  if (key !== null && !KEY.test(key)) return usage(`calmer: "${key}" is not a contribution key like FIX-1 or an issue number like 42`);
  const found = sourceOf(options, deps, ctx);
  if (!found.ok) return refusal(found.reason);
  const clonePath = options.clone === undefined ? null : resolve(ctx.cwd ?? process.cwd(), options.clone);
  return startContribution({ deps, key, clonePath, source: found.source });
}

const isApplyToken = (arg) => arg === "--apply" || arg.startsWith("--apply=");
const isApplyForm = (args) => args.length === 3 && args[0] === "send" && args[1] === "--apply" && !args[2].startsWith("-");

async function send({ options, positional }, deps, ctx) {
  if (options.apply !== undefined) return applySend({ deps, id: options.apply });
  if (options["text-file"] === undefined) return usage("calmer: send needs --text-file <file>, or --apply <preview-id>");
  const read = readText(resolve(ctx.cwd ?? process.cwd(), options["text-file"]));
  if (!read.ok) return refusal(...read.problems);
  return previewSend({ deps, key: positional[0] ?? null, issueOnly: options["issue-only"] === true, text: read.text });
}

const SPECS = Object.freeze({
  entry: { options: { values: ["--security", "--distinct", "--from-drift", "--command", "--error"] }, positional: 0, run: entry },
  start: { options: { values: ["--clone", "--from-drift"] }, positional: 1, run: start },
  send: { options: { values: ["--text-file", "--apply"], switches: ["--issue-only"] }, positional: 1, run: send },
});

export async function run(args, ctx = {}) {
  if (args.some(isApplyToken) && !isApplyForm(args)) return usage(APPLY_FORM);
  const verb = args[0] === "start" || args[0] === "send" ? args[0] : "entry";
  const spec = SPECS[verb];
  const parsed = parseArgs(verb === "entry" ? args : args.slice(1), spec.options);
  if (parsed.problems.length > 0 || parsed.positional.length > spec.positional) return usage(...parsed.problems);
  const made = await dependencies(ctx);
  if (made.failure !== undefined) return made.failure;
  return spec.run(parsed, made.deps, ctx);
}
