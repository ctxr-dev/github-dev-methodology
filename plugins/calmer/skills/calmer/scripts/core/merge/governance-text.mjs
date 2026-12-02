import { describeChange } from "./governance-diff.mjs";

export const ACCEPT_COMMAND = "calmer doctor --accept-rules";

const SHOWN = 12;
const PROVIDER_LINE = 160;

export const shortDigest = (digest) => String(digest).slice(0, SHOWN);
export const firstLine = (error, limit = Infinity) => String(error?.message ?? error).split("\n")[0].slice(0, limit);

export function storedText({ digest, accepted, movedTo }) {
  const base = accepted
    ? `Calmer read the rules again and stored the new fingerprint (${shortDigest(digest)}).`
    : `Calmer stored the fingerprint of the rules it read (${shortDigest(digest)}). It will ask you when they change.`;
  return typeof movedTo === "string" ? `${base} The earlier file could not be read and was moved to ${movedTo}.` : base;
}

export const sameText = ({ digest, accepted }) => `governance fingerprint ${shortDigest(digest)}, the same as the one Calmer stored${accepted ? "; there was nothing to accept" : ""}`;

export const unstoredText = (digest) => `governance fingerprint ${shortDigest(digest)}`;

export function changedText({ stored, facts }) {
  const diff = describeChange(stored.watched, facts.watched);
  const detail = diff === "" ? `the stored record keeps no detail, so the fingerprint went from ${shortDigest(stored.fingerprint)} to ${shortDigest(facts.fingerprint)}` : diff;
  return `The rules of this repository changed since Calmer last read them: ${detail}. Ask the user whether to read them again and adjust the repository settings. The stored fingerprint stays until they say yes. To accept, run: ${ACCEPT_COMMAND}.`;
}

export const invalidText = (path) => `The stored fingerprint file ${path} is not a record Calmer can read, so the rules cannot be compared. Ask the user whether to store them again. To store them again, run: ${ACCEPT_COMMAND}.`;

export const newerFormatText = (error) => `the stored fingerprint could not be used: ${firstLine(error)}; the file was not changed`;

export const storeFailedText = (error) => `the fingerprint could not be stored: ${firstLine(error)}`;

export const unreadableText = (error, accepted) => `the rules of this repository could not be read: ${firstLine(error, PROVIDER_LINE)}; ${accepted ? "--accept-rules did nothing and " : ""}the stored fingerprint was not changed`;

export const noReaderText = () => "--accept-rules did nothing: this repository has no rules that Calmer can read, so the stored fingerprint was not changed";

export const renamedText = ({ from, to }) => `This repository was renamed. Its Calmer settings are still under ${from}. Run: calmer config move ${from} ${to} to see a preview. Nothing moves until the user agrees and you run it again with --apply <preview-id>.`;
