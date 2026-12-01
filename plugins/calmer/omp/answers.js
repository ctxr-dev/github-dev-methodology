const DECISIONS = Object.freeze(["allow", "deny", "ask"]);
const RESULT_KEYS = Object.freeze(["content", "details", "isError"]);

export class ProtocolBreach extends Error {
  constructor(message) {
    super(`calmer: ${message}`);
    this.name = "ProtocolBreach";
  }
}

const isRecord = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

export function checkedDecision(answer) {
  if (!isRecord(answer) || !DECISIONS.includes(answer.d)) throw new ProtocolBreach("the hook answered with no decision");
  if (answer.d !== "allow" && (typeof answer.r !== "string" || answer.r === "")) throw new ProtocolBreach("a deny or ask answer came with no reason");
  if (answer.d === "allow" && answer.k !== undefined && answer.k !== "doctor") throw new ProtocolBreach("an allow answer came with an unknown kind");
  return answer;
}

export function resultPatch(out) {
  if (!isRecord(out)) throw new ProtocolBreach("the result hook answered with no object");
  if (Object.keys(out).some((key) => !RESULT_KEYS.includes(key))) throw new ProtocolBreach("the result hook answered with an unknown key");
  if (out.content !== undefined && !Array.isArray(out.content)) throw new ProtocolBreach("the result hook answered with content that is not a list");
  if (out.isError !== undefined && typeof out.isError !== "boolean") throw new ProtocolBreach("the result hook answered with isError that is not a boolean");
  const present = Object.entries(out).filter(([, value]) => value !== undefined);
  return present.length === 0 ? undefined : Object.fromEntries(present);
}
