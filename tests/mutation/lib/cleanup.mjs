const pending = new Set();

export function onCleanup(work) {
  pending.add(work);
  return () => pending.delete(work);
}

export function runCleanups() {
  for (const work of [...pending]) {
    pending.delete(work);
    try {
      work();
    } catch {
      continue;
    }
  }
}
