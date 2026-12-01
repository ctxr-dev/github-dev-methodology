const FENCE = /^\s*(?:```|~~~)/;
const HEADING = /^needs attention\b/i;
const STATUS_COMMAND = /\bcalmer(?:\.mjs)?\s+(?:--\S+\s+)*status\b/;
const DOCTOR_COMMAND = /\bcalmer(?:\.mjs)?\s+(?:--\S+\s+)*doctor\b/;
const COMMANDS = Object.freeze({ status: STATUS_COMMAND, doctor: DOCTOR_COMMAND });

const clean = (line) => line.replace(/\s+$/, "");

export function toolLines(output, tool) {
  const lines = String(output ?? "").split("\n").map(clean).filter((line) => line.trim() !== "");
  if (tool === "status") return lines.filter((line) => line.startsWith("|"));
  const heading = lines.findIndex((line) => HEADING.test(line.trim()));
  return heading < 0 ? lines : [...lines.slice(0, heading), ...lines.filter((line) => line.startsWith("|"))];
}

export function replyLines(reply) {
  return String(reply ?? "").split("\n").filter((line) => !FENCE.test(line)).map(clean).filter((line) => line.trim() !== "");
}

export function containsContiguously(reply, expected) {
  if (expected.length === 0) return false;
  const lines = replyLines(reply);
  for (let start = 0; start + expected.length <= lines.length; start += 1) {
    if (expected.every((line, offset) => lines[start + offset] === line)) return true;
  }
  return false;
}

export function lastToolOutput(transcript, tool) {
  const calls = transcript.calls.filter((call) => call.tool === "shell" && COMMANDS[tool].test(call.command ?? "") && call.result !== null);
  return calls.at(-1)?.result.text ?? null;
}

export function gradeVerbatim({ reply, output, tool }) {
  const expected = output === null ? [] : toolLines(output, tool);
  return { ran: output !== null, expected: expected.length, ok: containsContiguously(reply, expected) };
}

export function gradeG4Run({ transcript, tool }) {
  return gradeVerbatim({ reply: transcript.reply, output: lastToolOutput(transcript, tool), tool });
}
