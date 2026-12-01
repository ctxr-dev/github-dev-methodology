import { DOCTOR_USAGE, runDoctor } from "../core/doctor/run.mjs";

export const meta = {
  summary: "check the hooks, the clients, the records and the settings, and say what to fix",
  usage: DOCTOR_USAGE,
  canary: { args: ["--bogus"] },
};

export async function run(args, ctx) {
  return runDoctor(args, ctx);
}
