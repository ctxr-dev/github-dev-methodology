import { main } from "../../../plugins/calmer/skills/calmer/scripts/calmer.mjs";
import { createOutput } from "../../../plugins/calmer/skills/calmer/scripts/core/output.mjs";

function captured() {
  const written = { out: [], err: [] };
  const output = createOutput({ out: (text) => written.out.push(text), err: (text) => written.err.push(text), masker: { mask: async (text) => text } });
  return { output, out: () => written.out.join(""), err: () => written.err.join("") };
}

export const calmer = async (w, argv, extra = {}) => {
  const sink = captured();
  const exit = await main(argv, { output: sink.output, loadMasker: async () => null, makeContext: (base) => ({ ...base, ...w.base, ...extra }) });
  return { exit, out: sink.out(), err: sink.err() };
};
