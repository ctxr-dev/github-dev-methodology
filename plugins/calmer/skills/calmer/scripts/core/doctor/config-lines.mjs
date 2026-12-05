import { fail } from "./lines.mjs";

const detailOf = (error) => error.message.replace(/^calmer: /, "").replace(/\.$/, "");

export function configLines(ports) {
  const error = ports.layersRead?.error;
  if (error === null || error === undefined) return [];
  return [fail("config", `Calmer cannot read its settings, so commands that need them stop: ${detailOf(error)}. Fix this, then run calmer doctor again.`)];
}
