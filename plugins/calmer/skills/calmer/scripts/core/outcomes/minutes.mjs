const positive = (value) => Number.isInteger(value) && value > 0;

export function minutesFor(timeout, key) {
  if (positive(timeout)) return timeout;
  return positive(timeout?.[key]) ? timeout[key] : null;
}
