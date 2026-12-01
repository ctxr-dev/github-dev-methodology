const DIGITS = /^\d+$/;

export const takesNumber = (question, optionId) => question.takes?.[optionId] === "number";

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

export function amountOf(question, entry, problems) {
  const text = typeof entry.text === "string" ? entry.text.trim() : "";
  const amount = DIGITS.test(text) ? Number(text) : Number.NaN;
  if (Number.isSafeInteger(amount)) return amount;
  problems.push(`${question.id}: the option ${entry.option} needs a typed number, digits only: send {"question":"${question.id}","option":"${entry.option}","text":"7"}`);
  return undefined;
}
