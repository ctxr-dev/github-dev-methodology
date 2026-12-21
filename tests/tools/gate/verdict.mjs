import { describeCommit } from "./fingerprint.mjs";
import { readRecord } from "./record.mjs";
import { verify } from "./verify.mjs";

export function verdictOf({ cwd, sha, release = false, state }) {
  const { fingerprint, gateDigest } = describeCommit(cwd, sha);
  return { fingerprint, ...verify({ record: readRecord(state, fingerprint), fingerprint, gateDigest, release }) };
}
