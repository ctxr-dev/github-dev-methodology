const DRY_MODEL = "dry-run-model";

const kindOf = (run) => [run.eval, run.cell, run.setting ?? run.variant ?? run.tool ?? ""].join(":");

export const kindsOf = (plan) => plan.filter((run, at) => plan.findIndex((other) => kindOf(other) === kindOf(run)) === at);

export async function dryRun({ clients, models, runner, plan, out }) {
  let complete = true;
  for (const client of clients) {
    for (const run of kindsOf(plan)) {
      try {
        const planned = await runner.dry(run, { client, model: models[client] ?? DRY_MODEL });
        out(`world built: ${run.id}\n`);
        out(`would start: ${client} ${[planned.command, ...planned.args].join(" ")}\n`);
      } catch (error) {
        complete = false;
        out(`cannot build: ${run.id} for ${client}: ${error.message}\n`);
      }
    }
  }
  out("no client was started and no model was called\n");
  return complete;
}
