const ECHO_FLAG = /^-[neE]+$/;
const CONVERSION = /%(.?)/gs;
const SUPPORTED = new Set(["s", "b", "%"]);
const ESCAPE = /\\(?:x([0-9a-fA-F]{1,2})|u([0-9a-fA-F]{1,4})|U([0-9a-fA-F]{1,8})|0([0-7]{0,3})|([1-7][0-7]{0,2})|([^]))/g;
const NAMED = { a: "\x07", b: "\b", e: "\x1b", E: "\x1b", f: "\f", n: "\n", r: "\r", t: "\t", v: "\v", "\\": "\\", '"': '"', "'": "'" };

const decode = (text) =>
  text.replace(ESCAPE, (whole, hex, small, large, zero, octal, named) => {
    if (hex !== undefined) return String.fromCharCode(parseInt(hex, 16));
    if (small !== undefined) return String.fromCodePoint(parseInt(small, 16));
    if (large !== undefined) return String.fromCodePoint(Math.min(parseInt(large, 16), 0x10ffff));
    if (zero !== undefined) return String.fromCharCode(parseInt(zero === "" ? "0" : zero, 8));
    if (octal !== undefined) return String.fromCharCode(parseInt(octal, 8));
    return NAMED[named] ?? whole;
  });

function printed(format, args) {
  let used = 0;
  let held = false;
  const pass = () => {
    let out = "";
    let last = 0;
    for (const match of format.matchAll(CONVERSION)) {
      if (!SUPPORTED.has(match[1])) {
        held = true;
        return out;
      }
      out += decode(format.slice(last, match.index));
      last = match.index + match[0].length;
      if (match[1] === "%") {
        out += "%";
        continue;
      }
      const arg = args[used] ?? "";
      used += 1;
      out += match[1] === "b" ? decode(arg) : arg;
    }
    return out + decode(format.slice(last));
  };
  let text = pass();
  while (!held && used > 0 && used < args.length) text += pass();
  return held ? null : text;
}

export function echoedTexts(args) {
  let at = 0;
  let newline = "\n";
  while (at < args.length && ECHO_FLAG.test(args[at].value)) {
    if (args[at].value.includes("n")) newline = "";
    at += 1;
  }
  const body = args.slice(at).map((word) => word.value).join(" ");
  const plain = body + newline;
  const decoded = decode(body) + newline;
  return decoded === plain ? [plain] : [plain, decoded];
}

export function printfTexts(args) {
  const words = args[0]?.value === "--" ? args.slice(1) : args;
  if (words.length === 0 || words[0].value.startsWith("-")) return null;
  const text = printed(words[0].value, words.slice(1).map((word) => word.value));
  return text === null ? null : [text];
}
