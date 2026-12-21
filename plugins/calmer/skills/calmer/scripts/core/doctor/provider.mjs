import { ok } from "./lines.mjs";

export function providerLines(ports) {
  if (ports.account === null) return [];
  const off = ports.providerOff;
  return typeof off === "string" && off !== "" ? [ok("provider", off)] : [];
}
