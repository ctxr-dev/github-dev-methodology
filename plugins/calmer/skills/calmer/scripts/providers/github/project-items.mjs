const shownOf = (node) => String(node.text ?? node.number ?? node.date ?? node.name ?? node.title);

export async function readProject(query, { owner, number, org }) {
  const data = await query("project-fields", { owner, number, org });
  const project = (org ? data.organization : data.user)?.projectV2 ?? null;
  if (project === null) return null;
  const fields = project.fields.nodes.filter((node) => node.name !== undefined).map((node) => [node.name, {
    id: node.id, name: node.name, dataType: node.dataType, options: node.options,
    iterations: node.configuration === undefined ? undefined : [...node.configuration.iterations, ...node.configuration.completedIterations],
  }]);
  return { id: project.id, fields: new Map(fields) };
}

export async function readProjectItem(query, { owner, repo, number, projectId }) {
  const issue = (await query("project-item", { owner, name: repo, number })).repository?.issue;
  const found = (issue?.projectItems?.nodes ?? []).find((node) => node.project.id === projectId);
  if (found === undefined) return null;
  const named = found.fieldValues.nodes.filter((node) => node.field?.name !== undefined);
  return { id: found.id, values: new Map(named.map((node) => [node.field.name, shownOf(node)])) };
}

export async function addProjectItem(query, input) {
  return (await query("add-project-item", { input })).addProjectV2ItemById.item.id;
}

export const setProjectField = (query, input) => query("set-project-field", { input });
