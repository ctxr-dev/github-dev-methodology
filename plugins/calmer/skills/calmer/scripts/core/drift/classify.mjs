export const CLASSES = Object.freeze(["surface-changed", "auth", "network", "rate-limit", "user"]);
export const UNKNOWN_CLASS = "unknown";

function matches(signature, evidence) {
  const text = `${evidence.stderr ?? ""}\n${evidence.message ?? ""}`;
  const textOk = signature.pattern === undefined || new RegExp(signature.pattern, "i").test(text);
  const statusOk = signature.status === undefined || signature.status === evidence.status;
  const codeOk = signature.code === undefined || signature.code === evidence.code;
  return textOk && statusOk && codeOk;
}

export function classifyFailure(signatures, surface, evidence) {
  const hit = signatures.find((signature) => (signature.surface === surface || signature.surface === "*") && matches(signature, evidence ?? {}));
  return hit === undefined ? UNKNOWN_CLASS : hit.class;
}
