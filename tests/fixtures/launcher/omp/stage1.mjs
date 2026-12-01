const FORCED = /git\s+push\s+(?:--force|-f)\b/;

export function stage1(call) {
  const text = String(call.text).replace(/['"\\]/g, "");
  return FORCED.test(text) ? { decision: "deny", reason: "Calmer's hook is broken: run `calmer doctor` in a terminal" } : null;
}
