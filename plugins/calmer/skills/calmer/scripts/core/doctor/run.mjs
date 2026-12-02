import { usageResult } from "../config/failure.mjs";
import { CHECKS_DIR, runChecks } from "./discover.mjs";
import { ok } from "./lines.mjs";
import { doctorPorts } from "./ports.mjs";
import { ensureRecords } from "./records.mjs";
import { asEntries, doctorData, doctorExit, humanLines } from "./render.mjs";

export const DOCTOR_USAGE = "calmer doctor [--all] [--accept-rules] [--json]";

const FLAGS = Object.freeze(["--all", "--accept-rules"]);

export function parseDoctorArgs(args) {
  const unknown = args.find((arg) => !FLAGS.includes(arg));
  return unknown === undefined ? { all: args.includes("--all"), acceptRules: args.includes("--accept-rules") } : { problem: `calmer doctor: unexpected "${unknown}". usage: ${DOCTOR_USAGE}` };
}

const skippedLine = ({ name, reason }) => ok(name, `Skipped ${name}: ${reason}`);

export async function runDoctor(args, ctx = {}) {
  const parsed = parseDoctorArgs(args);
  if (parsed.problem !== undefined) return usageResult(parsed.problem, `usage: ${DOCTOR_USAGE}`);
  const ports = doctorPorts(ctx, { all: parsed.all, acceptRules: parsed.acceptRules });
  ports.recordsStep = await ensureRecords(ports);
  const { lines: found, skipped } = await runChecks({ dir: ctx.checksDir ?? CHECKS_DIR, ports });
  const lines = parsed.all ? [...found, ...skipped.map(skippedLine)] : found;
  return { exit: doctorExit(lines), lines: humanLines(lines, { all: parsed.all }), data: doctorData(lines), warnings: asEntries(lines, "warn"), errors: asEntries(lines, "fail") };
}
