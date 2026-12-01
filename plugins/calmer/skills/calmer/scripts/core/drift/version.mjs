const NUMERIC = /^\d+(?:\.\d+){0,3}$/;

export function parseVersion(text, pattern) {
  const found = new RegExp(pattern).exec(String(text ?? ""))?.[1];
  return typeof found === "string" && NUMERIC.test(found) ? found : null;
}

function partsOf(version) {
  const text = String(version);
  if (!NUMERIC.test(text)) throw new TypeError(`calmer: "${text}" is not a version number`);
  return text.split(".").map(Number);
}

export function compareVersions(left, right) {
  const a = partsOf(left);
  const b = partsOf(right);
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const diff = (a[index] ?? 0) - (b[index] ?? 0);
    if (diff !== 0) return Math.sign(diff);
  }
  return 0;
}
