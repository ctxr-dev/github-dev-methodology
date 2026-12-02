export const PROBE_RAN = "calmer probe ran:";
const TAIL_CHARS = 300;

const escaped = (text) => JSON.stringify(text).slice(1, -1);
const reached = (requests, text) => requests.some((entry) => entry.bodyText.includes(escaped(text)));
const check = (name, ok, detail) => (ok ? { name, ok } : { name, ok, detail });

export function checksOf({ run, agentTurns, requests, proof, toolNames, context, denyReason }) {
  const tail = String(run.output ?? "").slice(-TAIL_CHARS);
  return [
    check("the client called the fake model", agentTurns >= 1, `the client made no model call; its output ended with: ${tail}`),
    check("the session start context reached the model", reached(requests, context), `no model request held the session start text "${context}"`),
    check("the hook denied the probe call", proof !== null, `no deny proof was recorded; the shell tools the model saw: ${toolNames.join(", ") || "none"}`),
    check("the deny reached the model", reached(requests, denyReason), "no model request held the deny reason"),
    check("the denied probe did not run", !requests.some((entry) => entry.bodyText.includes(PROBE_RAN)), "a model request held the line that only a probe that ran prints"),
    check("the client ended on its own", run.timedOut !== true, "the client ran past its time limit and was stopped"),
  ];
}
