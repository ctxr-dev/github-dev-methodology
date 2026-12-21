const CARRIER_CALL = "credential-carrier";
const REFERENCE = /\$(?:\{(\w+)([^}]*)\}|(\w+))/g;
const LEFTOVER = /\$[A-Za-z_{(]|`/;
const SCHEME = /[a-z][a-z0-9+.-]*:\/\//gi;
const PACKAGE_AUTH = /_(?:authToken|auth|password)(?:=|\s+)\S*[$`]/;
const TOKEN_ASSIGNMENT = /^\w*(?:token|password|passwd|secret|credential|auth)\w*\+?=.*[$`]/i;
const AUTH_HEADER = /(?:^|[=\s"'])(?:(?:proxy-)?authorization|cookie|x-[\w-]*(?:token|key|secret|auth)[\w-]*)\s*:.*[$`]/i;
const CLOSERS = { "$(": ")", "${": "}" };

const known = (env, name) => (typeof env?.[name] === "string" ? env[name] : undefined);

function rewrite(text, env, valueFor) {
  return text.replaceAll(REFERENCE, (whole, braced, rest, plain) => {
    if (plain !== undefined) return known(env, plain) === undefined ? whole : valueFor(known(env, plain));
    const inner = rewrite(rest, env, valueFor);
    return known(env, braced) === undefined ? `\${${braced}${inner}}` : valueFor(known(env, braced)) + inner;
  });
}

const substituted = (text, env) => rewrite(text, env, (value) => value);

const withoutKnown = (text, env) => rewrite(text, env, () => "");

function userPartEnd(text, start) {
  const open = [];
  for (let at = start; at < text.length; at += 1) {
    const char = text[at];
    const top = open.at(-1);
    if (top === "`") {
      if (char === "`") open.pop();
    } else if (char === "`") open.push("`");
    else if (CLOSERS[text.slice(at, at + 2)] !== undefined) open.push(CLOSERS[text.slice(at, at++ + 2)]);
    else if (char === top) open.pop();
    else if (open.length === 0 && char === "@") return at;
    else if (open.length === 0 && /[/?#\s]/.test(char)) return -1;
  }
  return -1;
}

function userParts(line) {
  const parts = [];
  for (const match of line.matchAll(SCHEME)) {
    const start = match.index + match[0].length;
    const end = userPartEnd(line, start);
    if (end >= 0) parts.push(line.slice(start, end));
  }
  return parts;
}

function credentialParts(line) {
  const parts = userParts(line);
  if (PACKAGE_AUTH.test(line) || TOKEN_ASSIGNMENT.test(line) || AUTH_HEADER.test(line)) parts.push(line);
  return parts;
}

function sourceOf(part, env) {
  const left = withoutKnown(part, env);
  if (/\$\(|`/.test(left)) return "a command substitution";
  const name = /\$\{?([A-Za-z_]\w*)/.exec(left)?.[1];
  return name === undefined ? "a variable form that cannot be read here" : `the variable ${name}`;
}

export function withCarrier(call, env, base) {
  if (call.name !== CARRIER_CALL) return base;
  const parts = base.pieces.flatMap((piece) => piece.split("\n")).flatMap(credentialParts);
  const holding = parts.find((part) => LEFTOVER.test(withoutKnown(part, env)));
  return { ...base, pieces: base.pieces.map((piece) => substituted(piece, env)), unresolved: holding === undefined ? [] : [sourceOf(holding, env)] };
}
