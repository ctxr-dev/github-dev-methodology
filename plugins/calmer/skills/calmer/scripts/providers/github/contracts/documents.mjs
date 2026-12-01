import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export const PING = "query Ping { __typename }";
export const PING_NAME = "Ping";
const SUFFIX = ".graphql";

export function listDocuments(dir) {
  return readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((entry) => (entry.isDirectory() ? listDocuments(join(dir, entry.name)) : entry.name.endsWith(SUFFIX) ? [join(dir, entry.name)] : []));
}

export const readDocuments = (dir, read = readFileSync) => listDocuments(dir).map((file) => ({ file, text: String(read(file, "utf8")) }));

export const buildPing = (documents) => [PING, ...documents.map((document) => document.text)].join("\n");
