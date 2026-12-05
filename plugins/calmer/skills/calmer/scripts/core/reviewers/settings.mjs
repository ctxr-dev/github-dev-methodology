import { readFileSync } from "node:fs";

const DATA_FILE = new URL("../../../assets/data/review-people.json", import.meta.url);

export const reviewData = () => JSON.parse(readFileSync(DATA_FILE, "utf8"));

export const REVIEW_OFF = "review requests are off (review.enabled is false)";
export const reviewIsOff = (read) => read("review.enabled") === false;

export function settingsOf(config = {}, data = reviewData()) {
  return {
    draftFirst: config.draftFirst ?? "wait",
    requestLimit: data.requestLimit,
    settleSeconds: config.settleSeconds ?? data.settleSeconds,
    perPersonCap: config.perPersonCap ?? data.limits?.perPerson,
    nativeBotRules: data.nativeBotRules,
  };
}
