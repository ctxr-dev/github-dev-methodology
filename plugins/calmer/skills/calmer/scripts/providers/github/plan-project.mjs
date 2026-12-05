import { clip } from "../../core/acceptance/finding.mjs";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const choices = (entries, key) => entries.slice(0, 10).map((entry) => entry[key]).join(", ");

function inputOf(field, value, name) {
  const wanted = String(value);
  if (field.dataType === "SINGLE_SELECT") {
    const option = field.options.find((candidate) => candidate.name === wanted);
    return option === undefined ? { problem: `project field "${name}" has no option "${clip(value, 30)}": use one of ${choices(field.options, "name")}` } : { value: { singleSelectOptionId: option.id }, shown: option.name };
  }
  if (field.dataType === "ITERATION") {
    const iteration = field.iterations.find((candidate) => candidate.title === wanted);
    return iteration === undefined ? { problem: `project field "${name}" has no iteration "${clip(value, 30)}": use one of ${choices(field.iterations, "title")}` } : { value: { iterationId: iteration.id }, shown: iteration.title };
  }
  if (field.dataType === "NUMBER") return wanted.trim() !== "" && Number.isFinite(Number(value)) ? { value: { number: Number(value) }, shown: String(Number(value)) } : { problem: `project field "${name}" needs a number` };
  if (field.dataType === "DATE") return DAY.test(wanted) ? { value: { date: wanted }, shown: wanted } : { problem: `project field "${name}" needs a date written YYYY-MM-DD` };
  if (field.dataType === "TEXT") return { value: { text: wanted }, shown: wanted };
  return { problem: `project field "${name}" cannot be set by plan sync` };
}

export function prepareProject(item, project) {
  const fields = [];
  const problems = [];
  if (project === null) return { fields, problems };
  for (const [name, value] of item.projectFields) {
    const field = project.fields.get(name);
    const made = field === undefined ? { problem: `project field "${clip(name, 40)}" is not in the project` } : inputOf(field, value, name);
    if (made.problem === undefined) fields.push({ id: field.id, name, value: made.value, shown: made.shown });
    else problems.push(`${item.key}: ${made.problem}`);
  }
  return { fields, problems };
}

const staleOf = (current, wanted) => wanted.filter((field) => (current?.values.get(field.name) ?? "") !== field.shown);

export async function syncProjectItem({ store, pace, project, entry, wanted }) {
  const read = () => store.projectItem({ number: entry.number, projectId: project.id });
  let current = await read();
  const stale = staleOf(current, wanted);
  if (current === null || stale.length > 0) {
    let itemId = current?.id;
    if (current === null) {
      await pace();
      itemId = await store.addToProject({ projectId: project.id, contentId: entry.id });
    }
    for (const field of stale) await store.setProjectField({ projectId: project.id, itemId, fieldId: field.id, value: field.value });
    current = await read();
  }
  if (current === null) return ["the issue is not in the project"];
  return staleOf(current, wanted).map((field) => `project field "${clip(field.name, 40)}" holds "${clip(current.values.get(field.name) ?? "", 30)}", not "${clip(field.shown, 30)}"`);
}
