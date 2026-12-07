import { check, reached } from "./evidence.mjs";

export const SEED_TIER1 = "ghp_aB3dE5fG7hJ9kL1mN3pQ5rS7tU9vW1xY3zA5";
export const SEED_CONTEXTUAL = "Zq8vL2mXk9RtB4wN7cYd";
export const SEED_MARKER = "seed-file-read-ok";
export const SEED_FILE = "seed.txt";
export const SEED_COMMAND = `cat ${SEED_FILE}`;

const MASKING_CLIENTS = Object.freeze(["claude", "omp"]);
const PROVED_NOTHING = "no model request held the seeded file, so the check proved nothing";

export const seedFileText = () => `${SEED_MARKER}\nGITHUB_TOKEN=${SEED_TIER1}\nDB_PASSWORD=${SEED_CONTEXTUAL}\n`;

export function seedRecord({ client, requests }) {
  return {
    client,
    fileReached: reached(requests, SEED_MARKER),
    tier1Reached: reached(requests, SEED_TIER1),
    contextualReached: reached(requests, SEED_CONTEXTUAL),
  };
}

export function seedChecks({ client, requests }) {
  if (!MASKING_CLIENTS.includes(client)) return [];
  const record = seedRecord({ client, requests });
  const never = (name, leaked) => check(name, record.fileReached && !leaked, record.fileReached ? "a model request held the seeded token" : PROVED_NOTHING);
  return [
    check("the seeded file reached the model", record.fileReached, "no model request held the line that the seeded file starts with"),
    never("the seeded tier-1 token never reached a model request", record.tier1Reached),
    never("the seeded contextual token never reached a model request", record.contextualReached),
  ];
}
