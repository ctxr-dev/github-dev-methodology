import { endpointOf } from "./gh-endpoint.mjs";
import { optionsNamed } from "./options.mjs";
import { valueOf } from "./rows-kit.mjs";

export const MAX_BODY_CHARS = 1048576;

const UNREADABLE = Object.freeze({ readable: false, text: null });

function readFileText(path, context) {
  if (path === "-" || typeof context.readFile !== "function") return UNREADABLE;
  const result = context.readFile(path, context.cwd);
  if (result?.kind !== "file" || typeof result.text !== "string" || result.text.length > MAX_BODY_CHARS) return UNREADABLE;
  return { readable: true, text: result.text };
}

function fieldOf(option, context) {
  const entry = option.value ?? "";
  const at = entry.indexOf("=");
  if (at < 0) return null;
  const name = entry.slice(0, at);
  const text = entry.slice(at + 1);
  if (option.valueWord?.expands) return { name, ...UNREADABLE };
  if (option.names.includes("field") && text.startsWith("@")) return { name, ...readFileText(text.slice(1), context) };
  return { name, readable: true, text };
}

function inputFields(option, context) {
  if (option.valueWord?.expands) return null;
  const body = readFileText(option.value ?? "-", context);
  if (!body.readable) return null;
  try {
    const parsed = JSON.parse(body.text);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return Object.entries(parsed).map(([name, value]) => ({ name, readable: true, text: typeof value === "string" ? value : JSON.stringify(value) }));
  } catch {
    return null;
  }
}

function methodOf(command, hasBody) {
  const option = optionsNamed(command.options, "method").at(-1);
  if (option !== undefined) return String(option.value ?? "").toUpperCase();
  return hasBody ? "POST" : "GET";
}

export function readApi(command, context) {
  const endpoint = endpointOf(valueOf(command.operands[0] ?? ""));
  const fieldOptions = optionsNamed(command.options, "field", "raw-field");
  const input = optionsNamed(command.options, "input").at(-1) ?? null;
  const fields = new Map();
  for (const option of fieldOptions) {
    const field = fieldOf(option, context);
    if (field !== null) fields.set(field.name, field);
  }
  const body = input === null ? [] : inputFields(input, context);
  for (const field of body ?? []) if (!fields.has(field.name)) fields.set(field.name, field);
  return { endpoint, method: methodOf(command, fieldOptions.length > 0 || input !== null), fields, bodyUnreadable: body === null };
}

export function decidingField(api, name) {
  const field = api.fields.get(name);
  if (field !== undefined) return field;
  return api.bodyUnreadable ? { name, ...UNREADABLE } : null;
}
