const UNREADABLE = "a file that cannot be read";
const UTF16_LE = [0xff, 0xfe];
const UTF16_BE = [0xfe, 0xff];
const NUL_SHARE = 8;

export const SPECS = Object.freeze({
  gh: { carry: "bntF", bool: "dewc", longs: ["--body", "--notes", "--title", "--desc", "--message", "--body-file", "--notes-file", "--add"] },
  ghClose: { carry: "bntFc", bool: "dew", longs: ["--body", "--notes", "--title", "--desc", "--message", "--body-file", "--notes-file", "--add", "--comment"] },
  ghMerge: { carry: "bntF", bool: "dewcsmr", longs: ["--body", "--notes", "--title", "--desc", "--message", "--body-file", "--notes-file", "--add", "--subject"] },
  ghApi: { carry: "fF", bool: "", longs: ["--field", "--raw-field", "--input"] },
  ghGist: { carry: "dfar", bool: "pw", longs: ["--desc", "--filename", "--add", "--remove"] },
  curl: {
    carry: "dFTKH",
    bool: "sSvkLiIfgOjJGN0123456#aB",
    longs: ["--data", "--data-ascii", "--data-binary", "--data-raw", "--data-urlencode", "--json", "--form", "--form-string", "--upload-file", "--config"],
  },
  wget: { carry: "", bool: "", longs: ["--post-file", "--body-file", "--post-data", "--body-data"] },
  scp: { carry: "cDFiJloPSX", bool: "346ABCOpqRrsTv", longs: [] },
  rsync: {
    carry: "eBfMT",
    bool: "vqcarRbudlLkKHpEAXogDtUNJSnWxCmPzhi0syIO468F",
    longs: ["--exclude", "--exclude-from", "--include", "--include-from", "--files-from", "--filter", "--rsh", "--rsync-path", "--port", "--bwlimit", "--partial-dir", "--log-file", "--log-file-format", "--temp-dir", "--backup-dir", "--suffix", "--timeout", "--contimeout", "--chmod", "--chown", "--usermap", "--groupmap", "--max-size", "--min-size", "--max-delete", "--compare-dest", "--copy-dest", "--link-dest", "--out-format", "--password-file", "--read-batch", "--write-batch", "--only-write-batch", "--address", "--sockopts", "--iconv", "--checksum-choice", "--compress-choice", "--compress-level", "--skip-compress", "--block-size", "--modify-window", "--info", "--debug", "--stop-after", "--stop-at", "--time-limit", "--remote-option", "--copy-as", "--protocol"],
  },
});

export const CLOSING_VERBS = new Set(["close", "reopen"]);

export function ghSpec(sub, verb) {
  if (sub === "api") return SPECS.ghApi;
  if (sub === "gist") return SPECS.ghGist;
  if (CLOSING_VERBS.has(verb)) return SPECS.ghClose;
  return verb === "merge" ? SPECS.ghMerge : SPECS.gh;
}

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

const ENCODED_KEYS = new Set(["content", "contents"]);
const ENCODED_IN_TEXT = /\bcontents?"?\s*:\s*"([A-Za-z0-9+/=\\\s]{4,}?)"/g;

const decodeBase64 = (text) => Buffer.from(text.replaceAll(/\\[nr]|\s/g, ""), "base64").toString("utf8");

export function fieldParts(field) {
  const at = field.indexOf("=");
  return at < 0 ? { key: "", body: field } : { key: field.slice(0, at), body: field.slice(at + 1) };
}

function walkEncoded(value, found) {
  if (Array.isArray(value)) value.forEach((item) => walkEncoded(item, found));
  else if (value !== null && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      if (ENCODED_KEYS.has(key) && typeof item === "string") found.push(decodeBase64(item));
      else walkEncoded(item, found);
    }
  }
  return found;
}

export function decodedFields(text, key = "") {
  const own = key === "content" ? [decodeBase64(text ?? "")] : [];
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return [...own, ...[...String(text ?? "").matchAll(ENCODED_IN_TEXT)].map((match) => decodeBase64(match[1]))];
  }
  return [...own, ...walkEncoded(parsed, [])];
}
