import { phraseOf, placeOf, quoteOf } from "./question.mjs";

export const noneFound = (count) => `found none in ${count} files; this does not prove you have no rules`;

function tableLines(result, roots) {
  const header = `Overlap table: ${result.files.length} files read, ${result.skipped.length} skipped`;
  const rows = result.hits.map((hit) => `${hit.topic} | ${placeOf(hit.path, roots)}:${hit.line} | ${hit.quote}`);
  const skipped = result.skipped.map((item) => `skipped ${placeOf(item.path, roots)}: ${item.reason}`);
  return [header, ...rows, ...skipped].map((message, index) => ({ id: index === 0 ? "harness-scan.table" : "harness-scan.row", level: "ok", message }));
}

export function scanLines({ result, topics, roots, answeredKeys = [], all = false }) {
  const lines = [];
  if (result.hits.length === 0) lines.push({ id: "harness-scan", level: "ok", message: noneFound(result.files.length) });
  for (const topic of topics) {
    const hits = result.hits.filter((hit) => hit.topic === topic.id);
    if (hits.length === 0) continue;
    const yielding = topic.yields !== null;
    if (yielding && answeredKeys.includes(topic.yields.key) && !all) continue;
    const quoted = quoteOf(hits[0], roots);
    const message = yielding
      ? `Your rule on ${phraseOf(topic.id)} is at ${quoted}. Calmer asks about it only when you pick that topic in calmer init.`
      : `Your rule on ${phraseOf(topic.id)}, shown read-only: ${quoted}. Calmer's own handling of it stays as it is.`;
    lines.push({ id: `harness-scan.${topic.id}`, level: "ok", message });
  }
  if (all) lines.push(...tableLines(result, roots), { id: "harness-scan.exclusions", level: "ok", message: `Not read: ${result.exclusions.join("; ")}` });
  return lines;
}
