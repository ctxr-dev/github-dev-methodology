import { ok } from "./lines.mjs";

export function providerLines(ports) {
  const off = ports.providerOff;
  return typeof off === "string" && off !== "" ? [ok("provider", off)] : [];
}
