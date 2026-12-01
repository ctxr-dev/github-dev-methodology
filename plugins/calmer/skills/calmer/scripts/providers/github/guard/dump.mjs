export const TEXT_FIELDS = Object.freeze(["body", "title", "message", "messageBody", "messageHeadline", "headline", "description", "text", "comment", "content", "note", "summary", "reason"]);

const WRITE_METHODS = Object.freeze(["post", "put", "patch", "delete"]);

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

export function reduceGraphql(sdl) {
  const clean = stripSdl(String(sdl));
  const mutation = blocks(clean, "type").get("Mutation");
  if (mutation === undefined) throw new Error("calmer: the GraphQL schema has no Mutation type");
  const inputs = blocks(clean, "input");
  const found = [];
  for (const match of mutation.matchAll(/([a-z][A-Za-z0-9]*)\s*\(\s*input:\s*([A-Za-z0-9]+)!/g)) {
    const fields = [...(inputs.get(match[2]) ?? "").matchAll(/([A-Za-z_]\w*)\s*:/g)].map((field) => field[1]);
    found.push({ name: match[1], text: TEXT_FIELDS.filter((name) => fields.includes(name)) });
  }
  return found.sort((a, b) => byKey(a.name, b.name));
}

export function reduceRest(spec) {
  const found = [];
  for (const [route, item] of Object.entries(spec.paths ?? {})) {
    for (const method of WRITE_METHODS) {
      const operation = item[method];
      if (operation === undefined) continue;
      const properties = Object.keys(operation.requestBody?.content?.["application/json"]?.schema?.properties ?? {});
      found.push({ method: method.toUpperCase(), route, text: TEXT_FIELDS.filter((name) => properties.includes(name)) });
    }
  }
  return found.sort((a, b) => byKey(`${a.route} ${a.method}`, `${b.route} ${b.method}`));
}
