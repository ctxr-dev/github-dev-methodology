import { check, reached } from "./evidence.mjs";

export const FAILED_TIER1 = "ghp_Qw8eR1tY4uI7oP0aS3dF6gH9jK2lZ5xC8vB1";
export const FAILED_MARKER = "seed-failed-call-read-ok";
export const FAILED_FILE = "seed-failed.txt";
export const FAILED_COMMAND = `cat ${FAILED_FILE}; false`;

const MASKING_CLIENT = "omp";
const PROVED_NOTHING = "no model request held the failed call, so the check proved nothing";

export const failedFileText = () => `${FAILED_MARKER}\nerror: bad credential ${FAILED_TIER1}\n`;

export function failedRecord({ client, requests }) {
  return {
    client,
    failedFileReached: reached(requests, FAILED_MARKER),
    failedTier1Reached: reached(requests, FAILED_TIER1),
  };
}

export function failedChecks({ client, requests }) {
  if (client !== MASKING_CLIENT) return [];
  const record = failedRecord({ client, requests });
  return [
    check("the failed call reached the model", record.failedFileReached, "no model request held the line that the failing seeded file starts with"),
    check("the seeded token of a failed call never reached a model request", record.failedFileReached && !record.failedTier1Reached, record.failedFileReached ? "a model request held the seeded token of a failed call" : PROVED_NOTHING),
  ];
}
