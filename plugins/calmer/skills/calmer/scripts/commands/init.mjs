import { INIT_USAGE, runInit } from "../core/init/run.mjs";

export const meta = {
  description: "choose Calmer's settings for your defaults, an organization or one repository",
  usage: INIT_USAGE,
  surfaces: ["claude", "omp", "codex"],
  needs: [],
  canary: { args: ["--bogus"] },
};

export async function run(args, ctx) {
  return runInit(args, ctx);
}
