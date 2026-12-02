const UNREADABLE = "a file that cannot be read";
const UTF16_LE = [0xff, 0xfe];
const UTF16_BE = [0xfe, 0xff];
const NUL_SHARE = 8;

export const SPECS = Object.freeze({
  git: { carry: "mF", bool: "ainosevqpz", longs: ["--message", "--file"] },
  gh: { carry: "bntF", bool: "dewc", longs: ["--body", "--notes", "--title", "--desc", "--message", "--body-file", "--notes-file", "--add"] },
  ghApi: { carry: "fF", bool: "", longs: ["--field", "--raw-field", "--input"] },
  curl: {
    carry: "dFTK",
    bool: "sSvkLiIfgOjJGN0123456#aB",
    longs: ["--data", "--data-ascii", "--data-binary", "--data-raw", "--data-urlencode", "--json", "--form", "--form-string", "--upload-file", "--config"],
  },
  wget: { carry: "", bool: "", longs: ["--post-file", "--body-file", "--post-data", "--body-data"] },
});

const PATH_FLAGS = { curl: ["-T", "--upload-file", "-K", "--config"], wget: ["--post-file", "--body-file"] };
const FORM_FLAGS = ["-F", "--form"];
const unquote = (name) => name.replace(/^"(.*)"$/, "$1");

function splitWord(word, spec) {
  if (word.startsWith("--")) {
    const equals = word.indexOf("=");
    const name = equals < 0 ? word : word.slice(0, equals);
    if (!spec.longs.includes(name)) return { parts: [word], takes: false };
    return equals < 0 ? { parts: [word], takes: true } : { parts: [name, word.slice(equals + 1)], takes: false };
  }
  if (!/^-[^-]/.test(word)) return { parts: [word], takes: false };
  const letters = word.slice(1);
  for (let at = 0; at < letters.length; at += 1) {
    const letter = letters[at];
    if (spec.carry.includes(letter)) {
      const head = at > 0 ? [`-${letters.slice(0, at)}`] : [];
      const rest = letters.slice(at + 1);
      if (rest === "") return { parts: [...head, `-${letter}`], takes: true };
      return { parts: [...head, `-${letter}`, rest.startsWith("=") ? rest.slice(1) : rest], takes: false };
    }
    if (!spec.bool.includes(letter)) break;
  }
  return { parts: [word], takes: false };
}

export function separateAttached(words, from, spec) {
  if (spec === undefined) return words;
  const out = words.slice(0, from);
  for (let at = from; at < words.length; at += 1) {
    const { parts, takes } = splitWord(words[at], spec);
    out.push(...parts);
    if (takes && at + 1 < words.length) out.push(words[(at += 1)]);
  }
  return out;
}

function formFiles(field) {
  const equals = field.indexOf("=");
  const content = field.slice(equals + 1);
  if (equals < 0 || !/^[@<]/.test(content)) return [];
  const names = content.slice(1).split(";")[0];
  return (content[0] === "@" ? names.split(",") : [names]).map(unquote);
}

function encodedFile(field) {
  const at = field.indexOf("@");
  return field.includes("=") || at < 0 ? [] : [field.slice(at + 1)];
}

export function transferFiles(words) {
  const command = words[0];
  const paths = [];
  words.forEach((word, at) => {
    const value = words[at + 1];
    if (value === undefined) return;
    if (PATH_FLAGS[command]?.includes(word)) paths.push(value);
    else if (command === "curl" && FORM_FLAGS.includes(word)) paths.push(...formFiles(value));
    else if (command === "curl" && word === "--data-urlencode") paths.push(...encodedFile(value));
  });
  return paths;
}

const hasMark = (bytes, mark) => mark.every((byte, at) => bytes[at] === byte);
const withoutNuls = (text) => (text.includes("\u0000") ? `${text}\n${text.replaceAll("\u0000", "")}` : text);

function nulCount(bytes) {
  let count = 0;
  for (const byte of bytes) if (byte === 0) count += 1;
  return count;
}

function utf16Body(bytes) {
  return Buffer.from(bytes.subarray(2, 2 + ((bytes.length - 2) & ~1)));
}

export function decodeCarrier(bytes) {
  if (hasMark(bytes, UTF16_LE)) return { text: withoutNuls(utf16Body(bytes).toString("utf16le")) };
  if (hasMark(bytes, UTF16_BE)) return { text: withoutNuls(utf16Body(bytes).swap16().toString("utf16le")) };
  if (nulCount(bytes) * NUL_SHARE >= bytes.length && bytes.length > 0 && bytes.includes(0)) return { unresolved: UNREADABLE };
  return { text: withoutNuls(bytes.toString("utf8")) };
}
