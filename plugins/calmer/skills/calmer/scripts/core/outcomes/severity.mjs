import { reviewDefaults } from "./defaults.mjs";

export function severityOf(label, map = reviewDefaults().severity_map) {
  if (typeof label !== "string") return "top";
  const key = label.trim().toLowerCase();
  return Object.hasOwn(map, key) && map[key] === "lower" ? "lower" : "top";
}

export function effectiveSeverity({ label, map, editedByOther = false, editorReadable = true }) {
  if (!editorReadable || editedByOther) return "top";
  return severityOf(label, map);
}
