export const SCAN_STEP_LIMIT = 8_000_000;

export class ScanBudgetError extends Error {}

export const isScanLimit = (error) => error instanceof ScanBudgetError || (error instanceof RangeError && /call stack/i.test(error.message));

let remaining = Number.POSITIVE_INFINITY;
let spent = 0;
let tripped = 0;

export const scanStepsSpent = () => spent;
export const scanTrips = () => tripped;

function counted(error) {
  tripped += 1;
  return error;
}

export function charge(steps, result) {
  spent += steps + 1;
  remaining -= steps + 1;
  if (remaining < 0) throw counted(new ScanBudgetError("the scan took more steps than the budget allows"));
  return result;
}

export function withScanBudget(limit, work) {
  const saved = remaining;
  remaining = limit;
  try {
    return work();
  } finally {
    remaining = saved;
  }
}
