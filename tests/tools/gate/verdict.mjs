import { readRecord } from "./record.mjs";

export function verdictWith(tooling, { cwd, sha, release = false, state }) {
  const { fingerprint } = tooling.describeCommit(cwd, sha);
  const record = readRecord(state, fingerprint);
  return { fingerprint, ...tooling.verify({ record, fingerprint, release }) };
}
