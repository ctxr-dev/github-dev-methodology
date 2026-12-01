const SLACK_MS = 50;
const GROWTH = 4;
const ALLOWED_RATIO = 8;

function timeOf(run) {
  const started = performance.now();
  run();
  return performance.now() - started;
}

const bestOf = (run) => Math.min(timeOf(run), timeOf(run), timeOf(run));

export function growsLinearly(work, size) {
  work(size);
  return bestOf(() => work(GROWTH * size)) < ALLOWED_RATIO * bestOf(() => work(size)) + SLACK_MS;
}
