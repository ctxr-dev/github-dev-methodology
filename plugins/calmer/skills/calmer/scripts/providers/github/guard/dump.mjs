export const TEXT_FIELDS = Object.freeze(["body", "title", "message", "messageBody", "messageHeadline", "headline", "description", "text", "comment", "content", "note", "summary", "reason", "prompt", "general_instructions", "rationale", "commit_title", "commit_message", "sarif"]);

const WRITE_METHODS = Object.freeze(["post", "put", "patch", "delete"]);
const MAX_DEPTH = 8;
const GRAPHQL_FIELD = /([A-Za-z_]\w*)\s*:\s*(\[?)\s*([A-Za-z_]\w*)/g;
const RAW_BODY = "$body";

const stripSdl = (source) => source.replace(/"""[\s\S]*?"""/g, " ").replace(/"(?:[^"\\\n]|\\.)*"/g, '""').replace(/#[^\n]*/g, "");

function bodyOf(text, from) {
  let depth = 1;
  let at = from;
  while (at < text.length && depth > 0) {
    if (text[at] === "{") depth += 1;
    else if (text[at] === "}") depth -= 1;
    at += 1;
  }
  return text.slice(from, at - 1);
}

function blocks(text, keyword) {
  const found = new Map();
  for (const match of text.matchAll(new RegExp(`\\b${keyword}\\s+([A-Za-z_]\\w*)\\b[^{]*\\{`, "g"))) found.set(match[1], bodyOf(text, match.index + match[0].length));
  return found;
}

const byKey = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function textOrder(paths) {
  const unique = [...new Set(paths)];
  const top = TEXT_FIELDS.filter((name) => unique.includes(name));
  return [...top, ...unique.filter((path) => !top.includes(path)).sort(byKey)];
}

function graphqlText({ typeName, inputs, path = [], trail = [] }) {
  const body = inputs.get(typeName);
  if (body === undefined || trail.includes(typeName) || path.length > MAX_DEPTH) return [];
  const found = [];
  for (const [, name, list, type] of body.matchAll(GRAPHQL_FIELD)) {
    if (TEXT_FIELDS.includes(name)) found.push([...path, name].join("."));
    const here = list === "" ? [...path, name] : [...path, name, "[]"];
    if (inputs.has(type)) found.push(...graphqlText({ typeName: type, inputs, path: here, trail: [...trail, typeName] }));
  }
  return found;
}

export function reduceGraphql(sdl) {
  const clean = stripSdl(String(sdl));
  const mutation = blocks(clean, "type").get("Mutation");
  if (mutation === undefined) throw new Error("calmer: the GraphQL schema has no Mutation type");
  const inputs = blocks(clean, "input");
  const found = [];
  for (const match of mutation.matchAll(/([a-z][A-Za-z0-9]*)\s*\(\s*input:\s*([A-Za-z0-9]+)!/g)) found.push({ name: match[1], text: textOrder(graphqlText({ typeName: match[2], inputs })) });
  return found.sort((a, b) => byKey(a.name, b.name));
}

function follow(spec, node, trail) {
  let schema = node ?? null;
  let seen = trail;
  while (schema !== null && typeof schema === "object" && typeof schema.$ref === "string") {
    if (seen.includes(schema.$ref)) return { schema: null, seen };
    seen = [...seen, schema.$ref];
    const parts = schema.$ref.replace(/^#\//, "").split("/").map((part) => part.replaceAll("~1", "/").replaceAll("~0", "~"));
    schema = parts.reduce((at, part) => at?.[part], spec) ?? null;
  }
  return { schema: typeof schema === "object" ? schema : null, seen };
}

const declaresFields = (schema) => Object.keys(schema.properties ?? {}).length > 0;

function mapsToFields(spec, schema, seen) {
  if (typeof schema.additionalProperties !== "object") return false;
  const target = follow(spec, schema.additionalProperties, seen).schema;
  return target !== null && declaresFields(target);
}

function isFreeForm(spec, node, trail) {
  const { schema, seen } = follow(spec, node, trail);
  if (schema === null || Array.isArray(schema.enum) || schema.items !== undefined || declaresFields(schema) || mapsToFields(spec, schema, seen)) return false;
  const variants = [...(schema.oneOf ?? []), ...(schema.anyOf ?? [])];
  if (variants.length > 0) return variants.some((part) => isFreeForm(spec, part, seen));
  if (Array.isArray(schema.allOf)) return schema.allOf.every((part) => isFreeForm(spec, part, seen));
  return schema.type === "object" || schema.type === undefined;
}

function restText(spec, node, path, trail, found) {
  const { schema, seen } = follow(spec, node, trail);
  if (schema === null || path.length > MAX_DEPTH) return;
  for (const part of [...(schema.allOf ?? []), ...(schema.oneOf ?? []), ...(schema.anyOf ?? [])]) restText(spec, part, path, seen, found);
  for (const [name, child] of Object.entries(schema.properties ?? {})) {
    const target = follow(spec, child, seen).schema;
    if (target !== null && (TEXT_FIELDS.includes(name) || isFreeForm(spec, child, seen))) found.push([...path, name].join("."));
    restText(spec, child, [...path, name], seen, found);
  }
  if (schema.items !== undefined) restText(spec, schema.items, [...path, "[]"], seen, found);
  if (typeof schema.additionalProperties === "object") restText(spec, schema.additionalProperties, [...path, "{*}"], seen, found);
}

function requestText(spec, operation) {
  const found = [];
  const body = follow(spec, operation.requestBody, []).schema;
  for (const media of Object.values(body?.content ?? {})) {
    const root = follow(spec, media.schema, []).schema;
    if (root?.type === "string") found.push(RAW_BODY);
    else restText(spec, media.schema, [], [], found);
  }
  return textOrder(found);
}

export function reduceRest(spec) {
  const found = [];
  for (const [route, item] of Object.entries(spec.paths ?? {})) {
    for (const method of WRITE_METHODS) {
      if (item[method] !== undefined) found.push({ method: method.toUpperCase(), route, text: requestText(spec, item[method]) });
    }
  }
  return found.sort((a, b) => byKey(`${a.route} ${a.method}`, `${b.route} ${b.method}`));
}
