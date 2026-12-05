import { configValue, parseFlags } from "../core/acceptance/args.mjs";
import { DEFAULT_FORM, FORMS } from "../core/acceptance/rules.mjs";
import { configContext } from "../core/config/context.mjs";
import { EXIT } from "../core/output.mjs";

const USAGE = "calmer validate issues [--touched 1,2] [--since <iso>] [--state open|all] | tree <issue> [--up] | labels [--fix]";
export const meta = { description: "check issues, the issue tree and the label set", surfaces: "none", needs: ["github"], usage: USAGE, canary: { args: [] } };

const refuse = (...lines) => ({ exit: EXIT.usage, lines, errors: lines.map((message) => ({ message })) });
const lineOf = (item) => `${item.number === undefined ? "" : `#${item.number} `}${item.id} ${item.severity}: ${item.message} (fix: ${item.fix})`;
const failing = (findings) => findings.filter((item) => item.severity === "fail");

function numberOf(text) {
  const found = /^#?(\d{1,9})$/.exec(text ?? "") ?? /\/issues\/(\d{1,9})\/?$/.exec(text ?? "");
  return found === null ? null : Number(found[1]);
}

const outcome = (name, findings, extra = []) => {
  const bad = failing(findings);
  const lines = [...findings.map(lineOf), ...extra, bad.length === 0 ? `validate ${name}: ok` : `validate ${name}: ${bad.length} failing`];
  return { exit: bad.length === 0 ? EXIT.ok : EXIT.error, lines, data: { findings }, errors: bad.map((item) => ({ message: item.message })) };
};

async function issues(store, parsed, ctx) {
  const touched = new Set((parsed.options.touched ?? "").split(",").filter(Boolean).map(Number));
  if ([...touched].some((value) => !Number.isInteger(value) || value < 1)) return refuse("calmer: --touched is a list of issue numbers like 3,7");
  const since = parsed.options.since ?? null;
  if (since !== null && Number.isNaN(Date.parse(since))) return refuse("calmer: --since is a date like 2026-01-31");
  const state = parsed.options.state ?? "open";
  if (!["open", "all"].includes(state)) return refuse("calmer: --state is open or all");
  const form = configValue(ctx, "acceptance.form", DEFAULT_FORM);
  const result = store.validateIssues({ issues: await store.list({ states: state === "all" ? ["OPEN", "CLOSED"] : ["OPEN"] }), mode: configValue(ctx, "readiness.mode", "warn"), form: FORMS.includes(form) ? form : DEFAULT_FORM, since, touched });
  const legacy = result.legacy.map((tree) => `legacy tree #${tree.root}: ${tree.count} issues were not checked`);
  return outcome("issues", result.findings, [...legacy, `${result.checked} issues checked`]);
}

const profileOf = (ctx) => {
  const profile = typeof ctx.profile === "string" ? configContext(ctx).profiles.get(ctx.profile) : undefined;
  return profile === undefined || profile.sizes === null ? undefined : profile;
};

async function tree(store, parsed, ctx) {
  const number = numberOf(parsed.positional[1]);
  if (number === null) return refuse("calmer: validate tree needs an issue number or URL");
  const profile = parsed.options.up === true ? null : profileOf(ctx);
  if (profile === undefined) return refuse("calmer: validate needs the GitHub tracker, and this project does not use it");
  const all = await store.list({ states: ["OPEN", "CLOSED"] });
  if (parsed.options.up === true) {
    const up = store.validateUp({ issues: all, number });
    if (!up.found) return { exit: EXIT.error, lines: [`issue #${number} was not found`], errors: [{ message: `issue #${number} was not found` }] };
    return { exit: EXIT.ok, lines: [up.chain.map((member) => `#${member}`).join(" <- "), ...up.blockers.map((entry) => `#${entry.number} is blocked by open #${entry.blocker}`)], data: up };
  }
  const result = store.validateTree({ issues: all, root: number, profile });
  if (result.problem !== undefined) return { exit: EXIT.error, lines: [result.problem], errors: [{ message: result.problem }] };
  return outcome("tree", result.findings, [`${result.levels} levels under #${number}`]);
}

async function labels(store, parsed) {
  const hasIssueTypes = (await store.preflight()).types.size > 0;
  const first = store.validateLabels({ labels: await store.labels(), hasIssueTypes });
  if (parsed.options.fix !== true) return outcome("labels", first.findings);
  const applied = await store.fixLabels(first.fixes);
  const second = store.validateLabels({ labels: await store.labels(), hasIssueTypes });
  const result = outcome("labels", second.findings, [...applied.done, ...applied.failed]);
  return applied.failed.length > 0 ? { ...result, exit: EXIT.error } : result;
}

export async function run(args, ctx = {}) {
  const parsed = parseFlags(args, { values: ["--touched", "--since", "--state"], switches: ["--up", "--fix"] });
  const [sub] = parsed.positional;
  if (parsed.problems.length > 0 || !["issues", "tree", "labels"].includes(sub)) return refuse(...parsed.problems.map((problem) => `calmer: ${problem}`), `usage: ${USAGE}`);
  if (ctx.workItems === null || ctx.workItems === undefined) return refuse("calmer: validate needs the GitHub tracker, and this project does not use it");
  return { issues, tree, labels }[sub](ctx.workItems, parsed, ctx);
}
