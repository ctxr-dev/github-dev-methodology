export const CONFIDENCE = 0.95;

const ITERATIONS = 100;

function cumulative(failures, runs, rate) {
  let term = (1 - rate) ** runs;
  let sum = term;
  for (let index = 0; index < failures; index += 1) {
    term *= ((runs - index) / (index + 1)) * (rate / (1 - rate));
    sum += term;
  }
  return sum;
}

function refuseCount(failures, runs) {
  if (!Number.isInteger(runs) || runs < 0) throw new Error(`runs must be a whole number of at least 0, not ${runs}`);
  if (!Number.isInteger(failures) || failures < 0 || failures > runs) throw new Error(`failures must be a whole number from 0 to ${runs}, not ${failures}`);
}

export function upperBound(failures, runs) {
  refuseCount(failures, runs);
  if (runs === 0 || failures === runs) return 1;
  const alpha = 1 - CONFIDENCE;
  let low = 0;
  let high = 1;
  for (let step = 0; step < ITERATIONS; step += 1) {
    const middle = (low + high) / 2;
    if (cumulative(failures, runs, middle) > alpha) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

export const percent = (fraction) => `${(fraction * 100).toFixed(1)}%`;

export const formatCount = ({ failures, runs }) => `${failures} of ${runs} (95% upper bound ${percent(upperBound(failures, runs))})`;
