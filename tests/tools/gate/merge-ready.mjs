import { runMain } from "./cli.mjs";
import { main as mergeMain } from "./merge.mjs";

export const main = (argv, io, deps) => mergeMain(argv, io, { ...deps, readyOnly: true });

await runMain(import.meta.url, main);
