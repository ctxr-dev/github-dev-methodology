import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildTable, renderTable } from "../../plugins/calmer/skills/calmer/scripts/providers/github/guard/classify.mjs";
import { reduceGraphql, reduceRest } from "../../plugins/calmer/skills/calmer/scripts/providers/github/guard/dump.mjs";

export const REPO = join(fileURLToPath(import.meta.url), "../../..");
const GUARD = "plugins/calmer/skills/calmer/scripts/providers/github/guard";
export const PATHS = Object.freeze({
  dump: "tests/fixtures/change-host/dump/operations-dump.json",
  hand: `${GUARD}/classes.json`,
  table: `${GUARD}/operations.json`,
});

const readJson = (root, path) => JSON.parse(readFileSync(join(root, path), "utf8"));

export function regenerate({ root = REPO, dump = PATHS.dump } = {}) {
  const { table, problems } = buildTable({ dump: readJson(root, dump), hand: readJson(root, PATHS.hand) });
  return { text: renderTable(table), problems };
}

export function reduce(graphqlText, restText, source) {
  return { source, graphql: reduceGraphql(graphqlText), rest: reduceRest(JSON.parse(restText)) };
}

function optionOf(argv, name) {
  const at = argv.indexOf(name);
  return at < 0 ? undefined : argv[at + 1];
}

export function main(argv, root = REPO) {
  const [command = "check"] = argv;
  if (command === "reduce") {
    const [, graphqlFile, restFile, outFile] = argv;
    if (outFile === undefined) throw new Error("usage: classify-operations.mjs reduce <schema.graphql> <rest.json> <out.json>");
    const source = { graphql: graphqlFile, rest: restFile, fetched: optionOf(argv, "--fetched") ?? null };
    writeFileSync(outFile, `${JSON.stringify(reduce(readFileSync(graphqlFile, "utf8"), readFileSync(restFile, "utf8"), source))}\n`);
    return 0;
  }
  const { text, problems } = regenerate({ root, dump: optionOf(argv, "--dump") ?? PATHS.dump });
  for (const problem of problems) process.stderr.write(`${problem}\n`);
  if (problems.length > 0) return 1;
  if (command === "write") {
    writeFileSync(join(root, PATHS.table), text);
    return 0;
  }
  if (readFileSync(join(root, PATHS.table), "utf8") !== text) {
    process.stderr.write(`stale: ${PATHS.table}\n`);
    return 1;
  }
  return 0;
}

if (process.argv[1] !== undefined && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
