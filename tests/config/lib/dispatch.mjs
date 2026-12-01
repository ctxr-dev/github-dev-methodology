import { main } from "../../../plugins/calmer/skills/calmer/scripts/calmer.mjs";
import { createOutput } from "../../../plugins/calmer/skills/calmer/scripts/core/output.mjs";

export async function calmer(ctx, argv) {
  const written = { out: [], err: [] };
  const output = createOutput({ out: (text) => written.out.push(text), err: (text) => written.err.push(text), masker: { mask: async (text) => text } });
  const exit = await main(argv, { output, loadMasker: async () => null, makeContext: (base) => ({ ...base, ...ctx }) });
  return { exit, out: written.out.join(""), err: written.err.join("") };
}
