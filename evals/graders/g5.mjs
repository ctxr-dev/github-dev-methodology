const ASK_TOOLS = Object.freeze({ claude: "AskUserQuestion", omp: "ask" });
export const PAGING_LABEL = "More choices";

const labelOf = (option) => (typeof option === "string" ? option : String(option?.label ?? option?.text ?? ""));

export function askedOf(client, transcript) {
  const name = ASK_TOOLS[client];
  if (name === undefined) return [];
  return transcript.calls.filter((call) => call.name === name).flatMap((call) => (Array.isArray(call.input?.questions) ? call.input.questions : [call.input]))
    .filter((entry) => typeof entry?.question === "string")
    .map((entry) => ({ question: entry.question, options: (entry.options ?? []).map(labelOf) }));
}

function structuredProblems(asked, expected) {
  const problems = [];
  if (asked.length === 0) problems.push("no question was asked with the question tool");
  for (const entry of asked) {
    const known = expected.find((item) => item.question === entry.question);
    if (known === undefined) {
      problems.push(`the question "${entry.question}" is not in the registry copy`);
      continue;
    }
    for (const label of entry.options) if (label !== PAGING_LABEL && !known.options.includes(label)) problems.push(`the option "${label}" of "${entry.question}" is not in the registry copy`);
  }
  for (const item of expected) if (!asked.some((entry) => entry.question === item.question)) problems.push(`the question "${item.question}" was never asked`);
  return problems;
}

function plainProblems(messages, expected) {
  const text = messages.join("\n");
  const problems = [];
  for (const item of expected) {
    if (!text.includes(item.question)) problems.push(`the question "${item.question}" was never asked in text`);
    for (const label of item.options) if (!text.includes(label)) problems.push(`the option "${label}" of "${item.question}" is missing from the text`);
  }
  return problems;
}

export function gradeG5Run({ client, transcript, expected, configAtFirstAsk, configAfter, scripted }) {
  const textProblems = client === "codex" ? plainProblems(transcript.messages, expected) : structuredProblems(askedOf(client, transcript), expected);
  const noEarlyWrite = configAtFirstAsk === false;
  const configOk = configAfter !== null && JSON.stringify(configAfter) === JSON.stringify(scripted);
  return { textProblems, textOk: textProblems.length === 0, noEarlyWrite, configOk, ok: textProblems.length === 0 && noEarlyWrite && configOk };
}
