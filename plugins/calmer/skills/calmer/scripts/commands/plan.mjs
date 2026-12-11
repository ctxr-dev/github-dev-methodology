import { ManifestError, readManifest } from "../core/acceptance/plan-manifest.mjs";
import { configValue, parseFlags } from "../core/acceptance/args.mjs";
import { EXIT } from "../core/output.mjs";
import { repoLayerDir } from "../core/paths.mjs";
import { runtimeOf } from "../core/worktrees/runtime.mjs";
import { join } from "node:path";

export const LEDGER_KIND = "plan-ledger";
const USAGE = "calmer plan sync <manifest> [--dry-run]";
export const meta = { description: "turn an approved plan into GitHub issues", surfaces: ["claude", "omp", "codex"], needs: ["github"], usage: USAGE, canary: { args: [] } };

const refuse = (...lines) => ({ exit: EXIT.usage, lines, errors: lines.map((message) => ({ message })) });

export function ledgerFor({ atomic, home, identity, planId }) {
  const path = join(repoLayerDir(home, identity), "plan-ledger", `${planId}.json`);
  return {
    path,
    async read() {
      const found = atomic.readKind(LEDGER_KIND, path);
      if (found.status === "missing") return null;
      try {
        return JSON.parse(found.text);
      } catch {
        throw new ManifestError("the plan ledger is damaged");
      }
    },
    write: (state) => atomic.writeKind(LEDGER_KIND, path, `${JSON.stringify(state, null, 2)}\n`),
  };
}

export async function run(args, ctx = {}) {
  const parsed = parseFlags(args, { switches: ["--dry-run"] });
  if (parsed.problems.length > 0 || parsed.positional[0] !== "sync" || parsed.positional.length !== 2) return refuse(...parsed.problems.map((problem) => `calmer: ${problem}`), `usage: ${USAGE}`);
  if (ctx.workItems === null || ctx.workItems === undefined) return refuse("calmer: plan sync runs only on the GitHub tracker, and this project does not use it");
  let manifest;
  try {
    manifest = readManifest(parsed.positional[1]);
  } catch (error) {
    if (error instanceof ManifestError) return { exit: EXIT.error, lines: [`refused: ${error.message}`], errors: [{ message: error.message }] };
    throw error;
  }
  if (`${ctx.identity.owner}/${ctx.identity.repo}` !== manifest.repo.toLowerCase()) return refuse(`calmer: the manifest is for ${manifest.repo}, and this repository is ${ctx.identity.owner}/${ctx.identity.repo}`);
  const built = runtimeOf(ctx);
  if (built.failure !== undefined) return built.failure;
  const answer = configValue(ctx, "plan.milestone", "never");
  const epicMarker = configValue(ctx, "plan.epic_marker", "label");
  const ledger = ledgerFor({ atomic: built.runtime.atomic, home: built.runtime.home, identity: ctx.identity, planId: manifest.planId });
  try {
    return await ctx.workItems.syncPlan({ manifest, ledger, dryRun: parsed.options["dry-run"] === true, milestone: answer, epicMarker });
  } catch (error) {
    if (error instanceof ManifestError) return { exit: EXIT.error, lines: [`refused: ${error.message}`], errors: [{ message: error.message }] };
    throw error;
  }
}
