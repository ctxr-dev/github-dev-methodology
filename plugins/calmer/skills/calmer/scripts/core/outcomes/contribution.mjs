import { listRecords } from "../contribute/record.mjs";
import { checkPrivateStrings } from "../contribute/private-strings.mjs";
import { isUpstream } from "../identity.mjs";

const coversPull = (record, pull) => record.pull === pull || (record.state === "handoff" && record.pull === null);

export function replyCheckOf({ kit, pull, who }) {
  if (!isUpstream(kit.repository?.identity)) return null;
  const named = listRecords({ home: kit.home }).filter((record) => coversPull(record, pull));
  if (named.length === 0) return null;
  const logins = named.map((record) => record.login).filter((login) => typeof login === "string");
  const ports = { home: kit.home, exec: kit.exec, env: kit.env, who, sessionRoot: kit.repository.root, public: logins };
  return (text) => checkPrivateStrings(ports, [{ place: "text", text }]);
}
