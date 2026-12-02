import { readYamlRules } from "./yaml-rules.mjs";

export function read(text, path) {
  return readYamlRules(text, path);
}
