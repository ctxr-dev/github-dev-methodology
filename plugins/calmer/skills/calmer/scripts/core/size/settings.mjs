const KEYS = Object.freeze({
  sizeMode: "size.mode",
  exclude: "size.exclude",
  guide: "splitting.guide",
  mergeStyle: "merge.style",
  release: "release.automatic",
  label: "disclosure.label",
  trailer: "disclosure.trailer",
  mergePermission: "permissions.merge",
});

export const DEFAULTS = Object.freeze({
  "size.mode": "warn",
  "size.exclude": Object.freeze([]),
  "splitting.guide": "on",
  "merge.style": "squash",
  "release.automatic": "off",
  "disclosure.label": "hidden",
  "disclosure.trailer": "tool",
  "permissions.merge": "ask",
});

export function prSettings(read) {
  const value = (key) => {
    const found = typeof read === "function" ? read(key) : undefined;
    return found === undefined || found === null ? DEFAULTS[key] : found;
  };
  const settings = Object.fromEntries(Object.entries(KEYS).map(([name, key]) => [name, value(key)]));
  settings.exclude = Array.isArray(settings.exclude) ? settings.exclude.filter((entry) => typeof entry === "string" && entry !== "") : [];
  return Object.freeze(settings);
}
