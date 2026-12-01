import { stampGhCalls } from "./dispatch-stamp.mjs";
import { loadSeams } from "./seams.mjs";

stampGhCalls();

const [scripts, ...argv] = process.argv.slice(2);
const { load, masker, assertSendable } = await loadSeams(scripts);
const { main, installCrashHandlers } = await load("calmer.mjs");
const { createOutput } = await load("core/output.mjs");
const { productionContext } = await load("bootstrap.mjs");

const build = productionContext({ assertSendable });
const makeContext = async (base) => Object.defineProperty(await build(base), "assertSendable", { value: assertSendable, enumerable: false });

const output = createOutput();
installCrashHandlers({ output });
process.exitCode = await main(argv, { output, loadMasker: async () => masker, makeContext });
