import { parseFlags } from "../core/acceptance/args.mjs";
import { MAX_COUNT, planExtension } from "../core/acceptance/iteration-plan.mjs";
import { repoId } from "../core/identity.mjs";
import { holderOf } from "../core/leases/holder.mjs";
import { EXIT, currentMasker } from "../core/output.mjs";
import { buildPreview, readStoredPreview, verifyApply, writePreview } from "../core/preview.mjs";
import { runtimeOf } from "../core/worktrees/runtime.mjs";

const USAGE = "calmer iterations extend --count N --project <project-url> [--field <name>] [--apply <preview-id>]";
export const meta = { description: "add iterations to a project field, after a preview and the owner's confirmation", surfaces: "none", needs: ["github"], usage: USAGE, canary: { args: [] } };

const KIND = "iterations-extend";
const DEFAULT_FIELD = "Iteration";
const FIELD_NAME = /^[\p{L}\p{N} _.-]{1,50}$/u;
const PROJECT_PATH = /^\/(orgs|users)\/([A-Za-z0-9][A-Za-z0-9-]{0,38})\/projects\/(\d{1,9})(?:\/views\/\d{1,9})?\/?$/;
const COUNT = /^[1-9]\d{0,2}$/;
const PREVIEW_ID = /^[0-9a-f]{16}$/;

const fail = (...lines) => ({ exit: EXIT.error, lines, errors: lines.map((message) => ({ message })) });
const refuse = (...lines) => ({ exit: EXIT.usage, lines, errors: lines.map((message) => ({ message })) });

function parseProject(text, host) {
  let url;
  try {
    url = new URL(text ?? "");
  } catch {
    return null;
  }
  const found = PROJECT_PATH.exec(url.pathname);
  if (url.protocol !== "https:" || url.host.toLowerCase() !== host || found === null) return null;
  return { org: found[1] === "orgs", owner: found[2], number: Number(found[3]), url: `https://${url.host.toLowerCase()}/${found[1]}/${found[2]}/projects/${found[3]}` };
}

const lineOf = (item) => `  ${item.title} starts ${item.startDate} for ${item.duration} days`;
const keyOf = (item) => `${item.title}|${item.startDate}|${item.duration}`;
const sameList = (left, right) => JSON.stringify(left.map(keyOf).sort()) === JSON.stringify(right.map(keyOf).sort());
const fieldFlag = (field) => (field === DEFAULT_FIELD ? "" : ` --field '${field}'`);

function applyCommand({ count, project, field, id }) {
  return `calmer iterations extend --count ${count} --project ${project.url}${fieldFlag(field)} --apply ${id}`;
}

async function previewExtension({ found, plan, request, runtime, ctx }) {
  const masker = runtime.masker ?? currentMasker();
  const preview = await buildPreview({
    kind: KIND, touches: [{ type: "remote", ref: `${request.project.url}#${request.field}` }],
    repo: repoId(ctx.identity), session: holderOf(runtime.session).holder, home: runtime.home, now: (runtime.now ?? Date.now)(), mask: (text) => masker.mask(text),
    extra: { project: request.project.url, field: request.field, fieldId: found.fieldId, count: request.count, kept: plan.iterations.length - plan.added.length, added: plan.added },
  });
  await writePreview({ atomic: runtime.atomic, home: runtime.home, preview });
  const lines = [`iterations extend preview: ${request.project.url} field ${request.field}`, `keeps ${preview.kept} iterations and adds ${plan.added.length}:`, ...plan.added.map(lineOf)];
  lines.push(`preview-id: ${preview.id}`, `to apply: show this to the owner and ask; then run ${applyCommand({ ...request, id: preview.id })}; the client asks a second time`);
  return { exit: EXIT.ok, lines, data: { previewId: preview.id, added: plan.added } };
}

function checkPreview({ stored, id, request, found, plan, runtime, ctx }) {
  if (!PREVIEW_ID.test(id) || stored === null || stored.kind !== KIND) return `there is no iterations preview ${id}: run calmer iterations extend without --apply first (calmer help --all lists the maintenance commands)`;
  const verdict = verifyApply({ preview: stored, id, now: (runtime.now ?? Date.now)(), repo: repoId(ctx.identity), session: holderOf(runtime.session).holder, home: runtime.home });
  if (!verdict.ok) return verdict.message;
  if (stored.project !== request.project.url || stored.field !== request.field || stored.count !== request.count) return "the preview was made for another project, field or count: run the preview again";
  if (stored.fieldId !== found.fieldId || !sameList(stored.added, plan.added)) return "the iterations changed after the preview: run calmer iterations extend again (calmer help --all lists the maintenance commands)";
  return null;
}

async function applyExtension({ found, plan, request, runtime, ctx, store, id }) {
  const stored = PREVIEW_ID.test(id) ? readStoredPreview({ atomic: runtime.atomic, home: runtime.home, id }) : null;
  const problem = checkPreview({ stored, id, request, found, plan, runtime, ctx });
  if (problem !== null) return fail(`refused: ${problem}`);
  const written = await store.updateIterations({ fieldId: found.fieldId, startDate: plan.startDate, duration: plan.duration, iterations: plan.iterations });
  const active = written?.iterations ?? [];
  if (!sameList(active, plan.iterations)) {
    return fail("the read-back does not match what was written: check the project settings before running this again", `wanted ${plan.iterations.length} active iterations, found ${active.length}`, ...active.map(lineOf));
  }
  return { exit: EXIT.ok, lines: [`added ${plan.added.length} iterations to ${request.project.url} field ${request.field}:`, ...plan.added.map(lineOf), `read back: ${active.length} active iterations`], data: { added: plan.added } };
}

export async function run(args, ctx = {}) {
  const parsed = parseFlags(args, { values: ["--count", "--project", "--field", "--apply"] });
  if (parsed.problems.length > 0 || parsed.positional.length !== 1 || parsed.positional[0] !== "extend") return refuse(...parsed.problems.map((problem) => `calmer: ${problem}`), `usage: ${USAGE}`);
  const store = ctx.workItems;
  if (typeof store?.iterationField !== "function") return refuse("calmer: iterations run only on the GitHub tracker, and this project does not use it");
  const { count: countText, project: projectText, field = DEFAULT_FIELD, apply: id } = parsed.options;
  if (!COUNT.test(countText ?? "") || Number(countText) > MAX_COUNT) return refuse(`calmer: --count is a whole number from 1 to ${MAX_COUNT}`, `usage: ${USAGE}`);
  const project = parseProject(projectText, ctx.identity.host);
  if (project === null) return refuse(`calmer: --project is the https URL of a project on ${ctx.identity.host}, like https://${ctx.identity.host}/orgs/acme/projects/3`);
  if (!FIELD_NAME.test(field)) return refuse("calmer: --field is a field name of letters, digits, spaces, dots, dashes and underscores, up to 50 characters");
  const built = runtimeOf(ctx);
  if (built.failure !== undefined) return built.failure;
  const request = { count: Number(countText), project, field };
  const found = await store.iterationField({ owner: project.owner, number: project.number, name: field, org: project.org });
  if (!found.found) return fail(`refused: ${found.reason}`);
  const plan = planExtension(found.configuration, request.count);
  if (!plan.ok) return fail(`refused: ${plan.reason}`);
  const kit = { found, plan, request, runtime: built.runtime, ctx, store, id };
  return id === undefined ? previewExtension(kit) : applyExtension(kit);
}
