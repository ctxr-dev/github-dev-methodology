import { listRecords } from "../contribute/record.mjs";
import { checkPrivateStrings } from "../contribute/private-strings.mjs";
import { UPSTREAM_TARGET } from "../ports.mjs";

const UPSTREAM = UPSTREAM_TARGET.toLowerCase();

const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

const isUpstream = (identity) => isObject(identity) && `${identity.host}/${identity.owner}/${identity.repo}`.toLowerCase() === UPSTREAM;

const coversPull = (record, pull) => record.pull === pull || (record.state === "handoff" && record.pull === null);

export function replyCheckOf({ kit, pull, who }) {
  if (!isUpstream(kit.repository?.identity)) return null;
  const named = listRecords({ home: kit.home }).filter((record) => coversPull(record, pull));
  if (named.length === 0) return null;
  const logins = named.map((record) => record.login).filter((login) => typeof login === "string");
  const ports = { home: kit.home, exec: kit.exec, env: kit.env, who, sessionRoot: kit.repository.root, public: logins };
  return (text) => checkPrivateStrings(ports, [{ place: "text", text }]);
}
