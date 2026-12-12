function cycleFrom(changes, start) {
  const path = [];
  const finished = new Set();
  const visit = (id) => {
    const at = path.indexOf(id);
    if (at !== -1) return [...path.slice(at), id];
    if (finished.has(id)) return null;
    path.push(id);
    for (const need of changes.get(id)?.needs ?? []) {
      if (need === id) continue;
      const found = visit(need);
      if (found) return found;
    }
    path.pop();
    finished.add(id);
    return null;
  };
  return visit(start);
}

export function needCycleProblems(changes, folder) {
  const reported = new Set();
  const problems = [];
  for (const id of [...changes.keys()].sort()) {
    const cycle = cycleFrom(changes, id);
    if (cycle === null || cycle.some((member) => reported.has(member))) continue;
    cycle.forEach((member) => reported.add(member));
    problems.push(`${folder}/${cycle[0]}.json: needs form a cycle: ${cycle.join(" -> ")}`);
  }
  return problems;
}
