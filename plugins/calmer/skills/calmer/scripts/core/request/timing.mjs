const SECOND = 1000;
const MINUTE = 60 * SECOND;

export const TIMING = Object.freeze({
  spacingMs: SECOND,
  sustainedMs: 8 * SECOND,
  burst: 40,
  baseBackoffMs: MINUTE,
  maxBackoffMs: 15 * MINUTE,
  strikeDecayMs: 30 * MINUTE,
  maxSpacingShift: 3,
  secondaryCapMs: 15 * MINUTE,
  primaryCapMs: 65 * MINUTE,
  resetGraceMs: SECOND,
  staleMarginMs: MINUTE,
  leadSustainedSteps: 32,
});

export const LIMITS = Object.freeze({
  maxAttempts: 3,
  sliceMs: MINUTE,
  hookMaxWaitMs: 30 * SECOND,
  breakerMs: 30 * SECOND,
  busyTimeoutMs: 30 * SECOND,
  gateJitter: 0.2,
  unknownResetMs: MINUTE,
  pollMs: MINUTE,
  pollJitter: 0.15,
});
