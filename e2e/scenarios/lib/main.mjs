import { loadSeams } from "./seams.mjs";

const [scripts, ...argv] = process.argv.slice(2);
const { load, masker, assertSendable } = await loadSeams(scripts);
const { main, installCrashHandlers } = await load("calmer.mjs");
const { createOutput } = await load("core/output.mjs");
const { productionContext } = await load("bootstrap.mjs");

const output = createOutput();
installCrashHandlers({ output });
process.exitCode = await main(argv, { output, loadMasker: async () => masker, makeContext: productionContext({ assertSendable }) });
