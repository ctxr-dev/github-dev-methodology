import { parseManifest } from "../../../plugins/calmer/skills/calmer/scripts/core/acceptance/plan-manifest.mjs";
import { SANDBOX_SLUG } from "../identity.mjs";
import { runSteps, sandboxStore } from "../kit.mjs";
import { firstLine } from "../rest.mjs";

const FORBIDDEN = /resource not accessible|forbidden/i;
const PERMISSIONS = ['"Issue types: read"', '"Issue fields: read"'];
const EPIC_TYPES = ["Epic", "Feature"];
const CHILD_TYPE = "Task";
const BODIES = Object.freeze({ EPIC: "The epic of the live plan sync scenario.", FIRST: "The first child of the epic.", SECOND: "The second child of the epic. It waits for the first child." });

export function permissionProblem(error) {
  const reason = firstLine(error?.message ?? error);
  if (!FORBIDDEN.test(reason)) return reason;
  return `the token cannot read the organization issue types and fields (${reason}). Add the organization permissions ${PERMISSIONS.join(" and ")} to the agent token and run again`;
}

export function chooseTypes(types) {
  const epic = EPIC_TYPES.find((name) => types.has(name));
  return epic !== undefined && types.has(CHILD_TYPE) ? { epic, child: CHILD_TYPE } : null;
}

const isSingleSelect = (field) => field.dataType === "SINGLE_SELECT" || field.__typename === "IssueFieldSingleSelect";

export function chooseField(fields) {
  const all = [...fields.values()];
  const select = all.find((field) => isSingleSelect(field) && (field.options?.length ?? 0) > 0);
  if (select !== undefined) return { name: select.name, value: select.options[0].name };
  const number = all.find((field) => field.dataType === "NUMBER");
  if (number !== undefined) return { name: number.name, value: 3 };
  const text = all.find((field) => field.dataType === "TEXT");
  return text === undefined ? null : { name: text.name, value: "calmer-e2e" };
}

function manifestOf(names, pre) {
  const types = chooseTypes(pre.types);
  const field = chooseField(pre.fields);
  const fields = field === null ? {} : { [field.name]: field.value };
  const item = (key, kind, extra) => ({ key, title: names.title(kind), body: BODIES[key], labels: [], fields, type: null, ...extra });
  return {
    plan_id: names.planId,
    repo: SANDBOX_SLUG,
    items: [
      item("EPIC", "plan epic", { type: types?.epic ?? null }),
      item("FIRST", "plan child one", { type: types?.child ?? null, parent: "EPIC" }),
      item("SECOND", "plan child two", { type: types?.child ?? null, parent: "EPIC", blocked_by: ["FIRST"] }),
    ],
  };
}

function memoryLedger() {
  const held = { state: null, writes: 0 };
  return { held, read: async () => held.state, write: async (state) => { held.state = structuredClone(state); held.writes += 1; } };
}

const countOf = (list) => (Array.isArray(list) ? list.length : -1);

export const planSyncScenario = (names, state) => ({
  name: "plan sync: an epic and two children are created, read back with their field values and kept on a rerun",
  run: (ctx) => runSteps(async (check) => {
    const store = sandboxStore(ctx.gh, state.login ?? null);
    let pre;
    try {
      pre = await store.preflight();
    } catch (error) {
      check("the repository and organization preflight read was answered", false, permissionProblem(error));
      return;
    }
    check(`the preflight read ${pre.types.size} issue types and ${pre.fields.size} issue fields of the organization`, true);
    const field = chooseField(pre.fields);
    check("the organization defines an issue field that the plan can write and read back", field !== null, "define a single-select, number or text issue field in the organization settings");
    const manifest = parseManifest(JSON.stringify(manifestOf(names, pre)), process.cwd());
    const ledger = memoryLedger();
    const preview = await store.syncPlan({ manifest, ledger, dryRun: true });
    check("the dry run exits 0 and writes nothing", preview.exit === 0 && ledger.held.writes === 0, preview.lines.join("; "));
    const first = await store.syncPlan({ manifest, ledger });
    check("the plan sync exits 0", first.exit === 0, first.lines.join("; "));
    check("the plan sync created the epic and both children", countOf(first.data?.created) === 3, JSON.stringify(first.data?.created));
    check("the issue types, edges and field values read back without a mismatch", countOf(first.data?.mismatches) === 0, JSON.stringify(first.data?.mismatches));
    const numbers = Object.fromEntries(Object.entries(ledger.held.state?.items ?? {}).map(([key, entry]) => [key, entry.number]));
    const child = numbers.SECOND === undefined ? null : await store.readback(numbers.SECOND);
    const edges = child !== null && child.parent === numbers.EPIC && child.blockers.some((blocker) => blocker.number === numbers.FIRST);
    check("the second child reads back under the epic and blocked by the first child", edges, JSON.stringify(child && { parent: child.parent, blockers: child.blockers }));
    if (field !== null) check(`the issue field ${field.name} reads back as ${field.value}`, child?.fields.get(field.name) === String(field.value), String(child?.fields.get(field.name)));
    const again = await store.syncPlan({ manifest, ledger });
    check("a rerun with the same ledger exits 0", again.exit === 0, again.lines.join("; "));
    check("a rerun creates nothing and keeps all three items", countOf(again.data?.created) === 0 && countOf(again.data?.kept) === 3, JSON.stringify(again.data));
  }),
});
