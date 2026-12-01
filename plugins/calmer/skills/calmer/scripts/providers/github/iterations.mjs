export async function readIterationField(query, { owner, number, name, org }) {
  const data = await query("iteration-field", { owner, number, name, org });
  const project = (org ? data.organization : data.user)?.projectV2 ?? null;
  if (project === null) return { found: false, reason: `project ${number} of ${owner} was not found, or the token cannot read it` };
  const field = project.field;
  if (field === null || field.__typename !== "ProjectV2IterationField") return { found: false, reason: `project ${number} has no iteration field named ${JSON.stringify(name)}` };
  return { found: true, projectId: project.id, fieldId: field.id, name: field.name, configuration: field.configuration };
}

export async function writeIterations(query, { fieldId, startDate, duration, iterations }) {
  const data = await query("update-iterations", { input: { fieldId, iterationConfiguration: { startDate, duration, iterations } } });
  const field = data.updateProjectV2Field?.projectV2Field;
  if (field?.__typename !== "ProjectV2IterationField") throw new Error("calmer: the project did not return the iteration field after the write");
  return field.configuration;
}
