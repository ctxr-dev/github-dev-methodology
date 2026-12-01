const WORDS = { killed: "killed", survived: "SURVIVED", broken: "BROKEN" };
const STATUS_WIDTH = Math.max(...Object.values(WORDS).map((word) => word.length));

const mutantNumber = (mutant) => Number(mutant.slice(1));
const widest = (values) => Math.max(0, ...values.map((value) => value.length));
const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
const count = (results, status) => results.filter((result) => result.status === status).length;

export function countsOf(results) {
  return {
    total: results.length,
    killed: count(results, "killed"),
    survived: count(results, "survived"),
    broken: count(results, "broken"),
    mutants: new Set(results.map((result) => result.mutant)).size,
  };
}

export const exitCodeOf = (results) => (results.length > 0 && countsOf(results).killed === results.length ? 0 : 1);

function mutantLine(results) {
  const ids = [...new Set(results.map((result) => result.mutant))].sort((a, b) => mutantNumber(a) - mutantNumber(b));
  const parts = ids.map((id) => {
    const own = results.filter((result) => result.mutant === id);
    return `${id} ${count(own, "killed")} of ${own.length} killed`;
  });
  return `by plan mutant: ${parts.join(", ")}`;
}

function rowLines(results) {
  const idWidth = widest(results.map((result) => result.id));
  const mutantWidth = widest(results.map((result) => result.mutant));
  return results.map((result) => {
    const detail = result.status === "killed" ? result.by : result.reason;
    return `${WORDS[result.status].padEnd(STATUS_WIDTH)}  ${result.id.padEnd(idWidth)}  ${result.mutant.padEnd(mutantWidth)}  ${detail}`;
  });
}

function verdictLine({ total, survived, broken }) {
  if (total === 0) return "FAILED: the table holds no mutant, so nothing was proven";
  if (survived + broken === 0) return "OK: every mutant was killed by its named test";
  return `FAILED: ${survived} survived, ${broken} broken`;
}

export function formatReport(results) {
  const counts = countsOf(results);
  const head = `mutation report: ${plural(counts.total, "row")}, ${plural(counts.mutants, "plan mutant")}`;
  if (counts.total === 0) return `${head}\n${verdictLine(counts)}\n`;
  const summary = `killed ${counts.killed}, survived ${counts.survived}, broken ${counts.broken}`;
  return `${[head, ...rowLines(results), mutantLine(results), summary, verdictLine(counts)].join("\n")}\n`;
}

export function jsonReport(results) {
  const counts = countsOf(results);
  return {
    total: counts.total,
    failed: counts.survived + counts.broken,
    skipped: 0,
    killed: counts.killed,
    survived: counts.survived,
    broken: counts.broken,
    mutants: counts.mutants,
    rows: results.map(({ id, mutant, family, status, by, reason }) => ({ id, mutant, family, status, by, reason })),
  };
}
