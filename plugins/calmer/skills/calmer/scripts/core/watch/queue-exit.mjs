const OVER = Object.freeze(["merged", "closed", "left"]);
const GONE_READS = 2;

export function queueExitOf() {
  let held = null;
  let gone = 0;
  return function judged(snapshot) {
    const queue = snapshot.queue ?? null;
    if (queue !== null) {
      held = OVER.includes(queue.state) ? null : queue;
      gone = 0;
      return snapshot;
    }
    if (held === null) return snapshot;
    gone += 1;
    return { ...snapshot, queue: gone < GONE_READS ? held : { position: 0, state: "left" } };
  };
}
