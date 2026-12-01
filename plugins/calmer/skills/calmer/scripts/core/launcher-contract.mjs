export const REASON_MAX = 400;
export const END_TOKEN = "END";
export const DENY_LINE_PREFIX = "calmer: ";

export const ANSWER_KEYS = Object.freeze({ decision: "d", reason: "r", kind: "k" });
export const DECISIONS = Object.freeze({ allow: "allow", deny: "deny", ask: "ask" });
export const ANSWER_KINDS = Object.freeze({ doctor: "doctor" });
export const DENY_FORMS = Object.freeze({ exit2: "exit2", json: "json", none: "none" });
export const LAUNCHER_EXIT = Object.freeze({ decided: 0, denyExit2: 2, broken: 70 });

export const CLEARED_VARIABLES = Object.freeze([
  "NODE_OPTIONS",
  "NODE_PATH",
  "NODE_EXTRA_CA_CERTS",
  "LD_PRELOAD",
  "DYLD_INSERT_LIBRARIES",
]);

const row = (code, meaning) => Object.freeze({ code, meaning });

export const LAUNCHER_TABLE = Object.freeze([
  row("0", "decided: allow with empty output, ask, or a JSON deny on standard output"),
  row("2", "deny in the exit2 form: the line `calmer: <reason>` comes first on standard error"),
  row("70", "node-stage failure: the broken-launcher path, with no `calmer:` line"),
  row("any other", "counts as broken"),
]);

export const PROTOCOL_TOKENS = Object.freeze([
  row(END_TOKEN, "closes the one answer line"),
  row(ANSWER_KEYS.decision, "decision key"),
  row(ANSWER_KEYS.reason, "reason key"),
  row(ANSWER_KEYS.kind, "kind key"),
  row(DECISIONS.allow, "decision value"),
  row(DECISIONS.deny, "decision value"),
  row(DECISIONS.ask, "decision value"),
  row(ANSWER_KINDS.doctor, "kind value: the call was a doctor canary"),
]);

export function launcherOutcome(code) {
  if (code === LAUNCHER_EXIT.decided) return "decided";
  if (code === LAUNCHER_EXIT.denyExit2) return "deny";
  return "broken";
}

export function overlongTexts(texts, max = REASON_MAX) {
  return Object.entries(texts)
    .filter(([, text]) => String(text).length > max)
    .map(([name]) => name);
}

export function assertFixedTexts(texts, max = REASON_MAX) {
  const names = overlongTexts(texts, max);
  if (names.length > 0) throw new Error(`fixed reason text longer than ${max} characters: ${names.join(", ")}`);
}
