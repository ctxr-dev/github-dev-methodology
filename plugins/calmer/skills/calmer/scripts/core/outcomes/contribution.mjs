import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { checkPrivateStrings } from "../contribute/private-strings.mjs";
import { UPSTREAM_TARGET } from "../ports.mjs";

const UPSTREAM = UPSTREAM_TARGET.toLowerCase();

const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

function readRecord(path) {
  try {
    const value = JSON.parse(readFileSync(path, "utf8"));
    return isObject(value) && typeof value.id === "string" ? value : null;
  } catch {
    return null;
  }
}

export function contributionRecords(home) {
  let names;
  try {
    names = readdirSync(join(home, "contrib")).sort();
  } catch {
    return [];
  }
  return names.map((name) => readRecord(join(home, "contrib", name, "record.json"))).filter((record) => record !== null);
}

const isUpstream = (identity) => isObject(identity) && `${identity.host}/${identity.owner}/${identity.repo}`.toLowerCase() === UPSTREAM;

export function replyCheckOf({ kit, pull, who }) {
  if (!isUpstream(kit.repository?.identity)) return null;
  const named = contributionRecords(kit.home).filter((record) => record.pull === pull);
  if (named.length === 0) return null;
  const logins = named.map((record) => record.login).filter((login) => typeof login === "string");
  const ports = { home: kit.home, exec: kit.exec, env: kit.env, who, sessionRoot: kit.repository.root, public: logins };
  return (text) => checkPrivateStrings(ports, [{ place: "text", text }]);
}
