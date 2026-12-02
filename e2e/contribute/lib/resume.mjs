import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { previewId } from "../../scenarios/lib/cli.mjs";
import { callsTo, writesTo } from "./calls.mjs";
import { applyPreview } from "./flow.mjs";
import { BRANCH, LOGIN, UPSTREAM_SLUG } from "./world.mjs";

const RENEWED = /the project changed since the preview/;
const MAX_RENEWALS = 3;
const PULLS = `/repos/${UPSTREAM_SLUG}/pulls`;

export const pullPosts = (world) => writesTo(world, "POST", PULLS);

export const forkPosts = (world) => writesTo(world, "POST", `/repos/${UPSTREAM_SLUG}/forks`);

export const headReadBacks = (world) => callsTo(world, /^\/repos\/ctxr-dev\/calmer\/pulls$/).filter((entry) => entry.method === "GET" && entry.query?.head === `${LOGIN}:${BRANCH}`);

export const searchCalls = (world) => callsTo(world, /^\/search\//);

export function applyUntilSent(c, firstId, { afterRenewal = () => {} } = {}) {
  let id = firstId;
  for (let renewals = 0; renewals <= MAX_RENEWALS; renewals += 1) {
    const result = applyPreview(c, id);
    if (result.status === 0) return { result, id, renewals };
    const output = `${result.stdout}${result.stderr}`;
    assert.match(output, RENEWED, `the apply stopped for a reason other than a renewed preview\n${output}`);
    afterRenewal(result);
    id = previewId(result);
  }
  assert.fail(`the apply was still renewing after ${MAX_RENEWALS} renewals`);
}

const recordPath = (home, key) => join(home, "contrib", key, "record.json");

export const readRecordFile = (home, key) => JSON.parse(readFileSync(recordPath(home, key), "utf8"));

export const rewriteRecord = (home, key, patch) => writeFileSync(recordPath(home, key), `${JSON.stringify({ ...readRecordFile(home, key), ...patch }, null, 2)}\n`);
