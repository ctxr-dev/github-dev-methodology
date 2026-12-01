export const toolRowOf = (rows, client) => rows.find((row) => row.client === client && row.tools !== undefined);

export function diffTools(pinned, actual) {
  const have = new Set(actual);
  const want = new Set(pinned);
  return { added: [...have].filter((name) => !want.has(name)).sort(), removed: [...want].filter((name) => !have.has(name)).sort() };
}

export function toolListFinding(row, actual) {
  const { added, removed } = diffTools(row.tools.hooked, actual);
  if (added.length === 0 && removed.length === 0) return { row, status: "ok" };
  const parts = [...(added.length > 0 ? [`new: ${added.join(", ")}`] : []), ...(removed.length > 0 ? [`gone: ${removed.join(", ")}`] : [])];
  return { row, status: "warn", cause: "changed", detail: `the list of tools differs (${parts.join("; ")})` };
}

export function toolListResults(rows, lists = {}) {
  return Object.entries(lists).flatMap(([client, actual]) => {
    const row = toolRowOf(rows, client);
    return row === undefined || !Array.isArray(actual) ? [] : [toolListFinding(row, actual)];
  });
}
