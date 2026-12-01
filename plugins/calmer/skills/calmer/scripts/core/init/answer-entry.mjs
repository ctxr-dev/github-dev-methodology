export function optionIdOf(question, entry, problems) {
  const ids = question.options.map((option) => option.id);
  if (typeof entry.option === "string" && ids.includes(entry.option) && entry.text === undefined) return entry.option;
  problems.push(`${question.id}: ${JSON.stringify(entry.option ?? null)} is not an option id (use one of ${ids.join(", ")}; the ids stay English even when the text is translated)`);
  return undefined;
}

export function textOf(question, entry, problems) {
  if (typeof entry.text === "string" && entry.text.trim() !== "" && entry.option === undefined) return entry.text.trim();
  problems.push(`${question.id} is a typed answer: send {"question":"${question.id}","text":"..."} and no option`);
  return undefined;
}
