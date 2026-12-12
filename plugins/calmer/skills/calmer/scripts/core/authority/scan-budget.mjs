export const SCAN_STEP_LIMIT = 8_000_000;

export class ScanBudgetError extends Error {}

export const isScanLimit = (error) => error instanceof ScanBudgetError || (error instanceof RangeError && /call stack/i.test(error.message));

let remaining = Number.POSITIVE_INFINITY;

export function charge(steps, result) {
  remaining -= steps + 1;
  if (remaining < 0) throw new ScanBudgetError("the scan took more steps than the budget allows");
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
