import { DOCTOR_USAGE, runDoctor } from "../core/doctor/run.mjs";

export const meta = {
  description: "check that Calmer works on this machine and say what to fix",
  surfaces: ["claude", "omp", "codex"],
  needs: [],
  usage: DOCTOR_USAGE,
  canary: { args: ["--bogus"] },
};

export async function run(args, ctx) {
  return runDoctor(args, ctx);
}
