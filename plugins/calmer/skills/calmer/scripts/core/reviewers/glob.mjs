const REGEXP_SPECIALS = /[.+^${}()|[\]\\]/g;

function translate(pattern) {
  let source = "";
  for (let at = 0; at < pattern.length; at += 1) {
    const char = pattern[at];
    if (char === "*" && pattern[at + 1] === "*") {
      const startsSegment = at === 0 || pattern[at - 1] === "/";
      if (startsSegment && pattern[at + 2] === "/") {
        source += "(?:.*/)?";
        at += 2;
      } else {
        source += ".*";
        at += 1;
      }
    } else if (char === "*") source += "[^/]*";
    else if (char === "?") source += "[^/]";
    else source += char.replace(REGEXP_SPECIALS, "\\$&");
  }
  return source;
}

export function globRegExp(glob) {
  const trimmed = String(glob).trim();
  const bare = trimmed.replace(/^\/+/, "").replace(/\/+$/, "");
  const anchored = trimmed.startsWith("/") || bare.includes("/");
  const inside = trimmed.endsWith("/") ? "/.*" : "(?:/.*)?";
  return new RegExp(`^${anchored ? "" : "(?:.*/)?"}${translate(bare)}${inside}$`);
}

export const matchesGlob = (glob, path) => globRegExp(glob).test(path);
