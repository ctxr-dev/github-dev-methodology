export const T0 = 1_700_000_000_000;
export const SECOND = 1000;
export const MINUTE = 60 * SECOND;
export const DAY = 24 * 60 * MINUTE;

export function createClock(start = T0, { earlyMs = 0, onSleep = () => {} } = {}) {
  const state = { now: start };
  const sleeps = [];
  return {
    sleeps,
    now: () => state.now,
    set: (value) => {
      state.now = value;
    },
    advance: (ms) => {
      state.now += ms;
    },
    sleep: async (ms) => {
      sleeps.push(ms);
      state.now += ms > earlyMs ? ms - earlyMs : ms;
      onSleep(ms, state.now);
    },
    slept: () => sleeps.reduce((sum, ms) => sum + ms, 0),
  };
}
