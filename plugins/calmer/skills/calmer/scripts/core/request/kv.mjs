export function createMemoryKv() {
  const values = new Map();
  return Object.freeze({
    get: (key) => values.get(key) ?? 0,
    set: (key, value) => {
      values.set(key, value);
    },
    keys: (prefix) => [...values.keys()].filter((key) => key.startsWith(prefix)),
    transaction: (work) => work(),
  });
}
