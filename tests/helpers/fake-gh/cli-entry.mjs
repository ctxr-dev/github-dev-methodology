import { readFileSync } from "node:fs";
import { runFakeGh } from "./cli.mjs";

const argv = process.argv.slice(2);
const readsStdin = argv.some((arg, index) => (arg === "-" && argv[index - 1] === "--input") || arg === "--input=-" || arg.endsWith("=@-"));
const handlersDir = process.env.FAKE_GH_HANDLERS ?? new URL("./handlers/", import.meta.url).pathname;

const result = await runFakeGh({
  argv, env: process.env, cwd: process.cwd(), stdin: readsStdin ? readFileSync(0, "utf8") : "",
  readFile: (path) => readFileSync(path, "utf8"), handlersDir,
});
process.stdout.write(result.stdout);
process.stderr.write(result.stderr);
process.exitCode = result.exit;
