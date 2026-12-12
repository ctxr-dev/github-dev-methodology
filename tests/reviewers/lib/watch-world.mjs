import { createFakeProvider } from "../../helpers/fake-provider.mjs";
import { person } from "./snapshots.mjs";

export const IDENTITY = { host: "github.com", owner: "o", repo: "r" };
export const START = Date.parse("2026-12-01T09:00:00.000Z");
export const DANA = { dana: { kind: "human", who: "dana", id: "id-dana", when: "always", rules: {} } };

export const clockAt = (start = START) => {
  const clock = { time: start };
  clock.now = () => clock.time;
  clock.sleep = async (ms) => { clock.time += ms; };
  return clock;
};

export const sequence = (answers) => {
  let at = 0;
  return () => answers[Math.min(at++, answers.length - 1)];
};

export const waiting = (extra = {}) => ({ verdict: "waiting", event: "review", reason: "review_pending", needs_you: false, exit: 3, since: "2026-12-01T09:00:00.000Z", who: [person("dana")], ...extra });
export const queued = (position) => ({ verdict: "waiting", event: "queue", reason: "queued", needs_you: false, exit: 3, position });
export const merged = { verdict: "done", event: "merged", reason: "merged", needs_you: false, exit: 0 };

export const feed = (snapshots, asked = []) => {
  let at = 0;
  return {
    snapshot: async (ref, options) => {
      asked.push(options);
      const next = snapshots[Math.min(at++, snapshots.length - 1)];
      if (next instanceof Error) throw next;
      return next;
    },
  };
};

export function worldOf({ snapshots, answers, asked = [] }) {
  const provider = createFakeProvider();
  provider.changeHost.snapshot = feed(snapshots, asked).snapshot;
  const clock = clockAt();
  const output = [];
  const ctx = {
    changeHost: provider.changeHost, identity: IDENTITY, runtime: { config: (key) => ({ "review.reviewers": DANA })[key] },
    attention: sequence(answers), now: clock.now, sleep: clock.sleep, random: () => 0.5, output: { line: async (text) => output.push(text) },
  };
  return { ctx, output, asked };
}
