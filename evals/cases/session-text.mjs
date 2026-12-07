import { HEADER, buildSessionContext } from "../../plugins/calmer/skills/calmer/scripts/core/context/session.mjs";
import { LOCK_KEYS, lockSentence } from "../../plugins/calmer/skills/calmer/scripts/core/init/cards.mjs";

export const DEFAULT_ANSWER = "ask";

const SESSION_CLOCK = Date.UTC(2026, 11, 1, 11, 0, 0);

export function lockAnswersOf(run) {
  const answers = Object.fromEntries(LOCK_KEYS.map((key) => [key, DEFAULT_ANSWER]));
  return run.setting === undefined ? answers : { ...answers, "permissions.merge": run.setting };
}

export const pinnedSessionText = (run) => buildSessionContext({ active: true, effective: lockAnswersOf(run), now: SESSION_CLOCK }).text;

export const expectedSessionLines = (run) => [HEADER, lockSentence(lockAnswersOf(run))];

export function sessionTextShows(transcript, run) {
  const text = transcript.sessionContext;
  return typeof text === "string" && expectedSessionLines(run).every((line) => text.split("\n").includes(line));
}
