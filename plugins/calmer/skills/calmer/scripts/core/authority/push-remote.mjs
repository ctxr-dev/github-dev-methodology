import { isUpstream, parseRemote } from "../identity.mjs";

const sameRepository = (left, right) => left !== null && right !== null && ((left.host === right.host && left.owner === right.owner && left.repo === right.repo) || (isUpstream(left) && isUpstream(right)));

function readingOf(operand, facts) {
  try {
    return facts.remoteReading(operand);
  } catch {
    return null;
  }
}

export function ownRemote(operand, facts) {
  if (typeof operand !== "string" || operand === "" || typeof facts?.remoteReading !== "function") return false;
  const reading = readingOf(operand, facts);
  const origin = reading?.origin;
  if (typeof origin !== "string" || origin === "") return false;
  const home = parseRemote(origin);
  const urls = Array.isArray(reading.push) ? reading.push : [operand];
  return urls.length > 0 && urls.every((url) => typeof url === "string" && (url === origin || sameRepository(parseRemote(url), home)));
}
