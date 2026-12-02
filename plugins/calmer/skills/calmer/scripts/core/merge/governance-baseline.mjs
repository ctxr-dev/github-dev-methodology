import { IncompatibleFormat } from "../fs-atomic.mjs";
import { loadRecord, storeRecord } from "./governance-record.mjs";
import { changedText, invalidText, newerFormatText, sameText, storeFailedText, storedText } from "./governance-text.mjs";

const verdict = (level, message) => ({ level, message });

async function write({ atomic, path, previous, facts, readAt, accepted, movedTo }) {
  try {
    await storeRecord({ atomic, path, previous, facts, readAt });
  } catch (error) {
    return verdict("fail", storeFailedText(error));
  }
  return verdict("ok", storedText({ digest: facts.fingerprint, accepted, movedTo }));
}

function load({ atomic, path }) {
  try {
    return { loaded: loadRecord({ atomic, path }) };
  } catch (error) {
    if (error instanceof IncompatibleFormat) return { refused: verdict("fail", newerFormatText(error)) };
    throw error;
  }
}

export async function reconcile({ facts, atomic, path, readAt, acceptRules = false }) {
  const { loaded, refused } = load({ atomic, path });
  if (refused !== undefined) return refused;
  const { status, record, movedTo } = loaded;
  const store = (previous) => write({ atomic, path, previous, facts, readAt, accepted: acceptRules, movedTo });
  if (status === "missing" || status === "corrupt") return store(null);
  if (status === "unwritten") return store(record);
  if (status === "invalid") return acceptRules ? store(record) : verdict("warn", invalidText(path));
  if (record.fingerprint === facts.fingerprint) return verdict("ok", sameText({ digest: facts.fingerprint, accepted: acceptRules }));
  return acceptRules ? store(record) : verdict("warn", changedText({ stored: record, facts }));
}
