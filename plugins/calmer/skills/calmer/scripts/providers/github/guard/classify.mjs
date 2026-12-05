import { PR_STEPS } from "../../../core/authority/lock-reasons.mjs";

export const CLASSES = Object.freeze(["merge", "auto-merge", "commit", "push", "pr", "always-deny", "admin", "other"]);
const PR_ROW_STEPS = Object.freeze(PR_STEPS.map((action) => action.replace(/^pr-/, "")));

const NEAR_WORDS = ["pullrequest", "review", "comment", "thread", "branch", "issue", "merge", "commit", "push", "enqueue"];
const ADMIN_WORDS = ["ruleset", "protection", "environment", "deployment", "repository"];
const NEAR_ROUTE = /\/(pulls|issues|reviews|comments|threads|branches|merges?|merge-[a-z]+|commits|git|contents|stacks|refs)(\/|$)/;
const ADMIN_ROUTE = /\/(rulesets|environments|deployments|pending_deployments|protection)(\/|$)|^\/repos\/\{owner\}\/\{repo\}$|\/(transfer|topics|visibility)$/;

const compact = (name) => name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase().split(" ");
export const nearName = (name) => compact(name).join("").length > 0 && (NEAR_WORDS.some((word) => compact(name).join("").includes(word)) || compact(name).some((word) => word === "ref" || word === "refs"));
export const adminName = (name) => ADMIN_WORDS.some((word) => compact(name).join("").includes(word));
const slug = (route) => route.replace(/[{}]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase();

const entryOf = (form, op) => (form === "graphql"
  ? { form, key: op.name, id: `gql-${op.name}`, text: op.text, near: nearName(op.name), admin: adminName(op.name), identity: { name: op.name } }
  : { form, key: `${op.method} ${op.route}`, id: `rest-${op.method.toLowerCase()}-${slug(op.route)}`, text: op.text, near: NEAR_ROUTE.test(op.route), admin: ADMIN_ROUTE.test(op.route), identity: { method: op.method, route: op.route } });

function checkRow(source, entry, viaFamily) {
  const problems = [];
  const at = `${entry.form} ${entry.key}`;
  if (!CLASSES.includes(source.class)) problems.push(`${at}: ${source.class} is not a class`);
  if (source.class === "pr" && !PR_ROW_STEPS.includes(source.step)) problems.push(`${at}: a pr row needs a step of ${PR_ROW_STEPS.join(", ")}`);
  if (source.class === "other" && !(typeof source.reason === "string" && source.reason !== "")) problems.push(`${at}: an other row needs a one-line reason`);
  if (source.class === "other" && entry.admin) problems.push(`${at}: an administration name cannot be other`);
  if (viaFamily && entry.near && source.class !== "admin") problems.push(`${at}: a family cannot classify a name that touches pull requests, reviews, comments, threads, branches, issues, merges, commits or pushes: it needs an exact row`);
  if (!viaFamily && entry.text.length > 0 && source.send !== true && !(typeof source.noSend === "string" && source.noSend !== "")) problems.push(`${at}: the text field ${entry.text.join(", ")} needs send or a noSend reason`);
  return problems;
}

const rowOf = (entry, source, viaFamily) => {
  const send = viaFamily && entry.text.length > 0 && source.noSend === undefined ? true : source.send;
  const { names, routes, form, pattern, ...rest } = source;
  return { id: entry.id, form: entry.form, ...entry.identity, ...rest, ...(send === true ? { send: true } : {}) };
};

export function classifyForms(forms) {
  const problems = [];
  const seen = new Set();
  for (const form of forms) {
    const entry = { form: "gh", key: form.path, text: [], near: false, admin: false };
    problems.push(...checkRow(form, entry, false));
    if (seen.has(form.id)) problems.push(`gh ${form.path}: the id ${form.id} is listed twice`);
    seen.add(form.id);
  }
  return { rows: [...forms].sort((a, b) => (a.id < b.id ? -1 : 1)), problems };
}

export function classifyDump(dump, hand) {
  const exact = new Map();
  for (const source of hand.exact) for (const key of source.names ?? source.routes) exact.set(`${source.form} ${key}`, source);
  const families = hand.families.map((family) => ({ ...family, test: new RegExp(family.pattern) }));
  const entries = [...dump.graphql.map((op) => entryOf("graphql", op)), ...dump.rest.map((op) => entryOf("rest", op))];
  const present = new Set(entries.map((entry) => `${entry.form} ${entry.key}`));
  const problems = [...exact.keys()].filter((key) => !present.has(key)).map((key) => `${key}: the hand rows name an operation that the dump does not hold`);
  const operations = [];
  for (const entry of entries) {
    const key = `${entry.form} ${entry.key}`;
    const source = exact.get(key);
    const family = source === undefined ? families.find((candidate) => candidate.form === entry.form && candidate.test.test(entry.key)) : undefined;
    const chosen = source ?? family;
    if (chosen === undefined) {
      problems.push(`${key}: no class${entry.near ? " (a near-miss name: it needs an exact row)" : ""}`);
      continue;
    }
    const found = checkRow(chosen, entry, family !== undefined);
    problems.push(...found);
    if (found.length === 0) operations.push(rowOf(entry, chosen, family !== undefined));
  }
  return { operations, problems };
}

export function buildTable({ dump, hand }) {
  const forms = classifyForms(hand.gh);
  const dumped = classifyDump(dump, hand);
  return { table: { v: 1, sources: dump.source, forms: forms.rows, operations: dumped.operations }, problems: [...forms.problems, ...dumped.problems] };
}

export function renderTable(table) {
  const lines = (rows) => rows.map((row) => JSON.stringify(row)).join(",\n");
  return `{"v":${table.v},"sources":${JSON.stringify(table.sources)},\n"forms":[\n${lines(table.forms)}\n],\n"operations":[\n${lines(table.operations)}\n]}\n`;
}
