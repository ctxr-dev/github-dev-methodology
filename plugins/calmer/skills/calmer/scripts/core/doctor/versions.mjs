const PARTS = /^(\d+)\.(\d+)(?:\.(\d+))?/;

export function parseVersion(text) {
  const found = PARTS.exec(String(text ?? ""));
  return found === null ? null : [Number(found[1]), Number(found[2]), Number(found[3] ?? 0)];
}

export function compareVersions(left, right) {
  const a = parseVersion(left);
  const b = parseVersion(right);
  if (a === null || b === null) return null;
  for (let part = 0; part < 3; part += 1) if (a[part] !== b[part]) return a[part] < b[part] ? -1 : 1;
  return 0;
}

export const isBelow = (version, floor) => compareVersions(version, floor) === -1;
export const isAbove = (version, ceiling) => compareVersions(version, ceiling) === 1;
