const OBJECT_ID = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/;
const MODE = /^[0-7]{6}$/;
const STATUS = /^[ADMT]+$/;
const NO_OBJECT = /^0+$/;
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/gu;

export const namesArgs = (patchArgs) => patchArgs.flatMap((arg) => (arg === "-p" ? ["-z", "--raw"] : [arg]));

export const labelOf = (path) => path.replace(CONTROL, (char) => `\\u{${char.codePointAt(0).toString(16)}}`);

export function createCollector(cap) {
  let text = "";
  const take = (chunk) => {
    text += chunk;
    return text.length > cap;
  };
  return { feed: take, end: take, text: () => text };
}

function blocksOf(meta, path) {
  const parents = /^:+/.exec(meta)?.[0].length ?? 0;
  const fields = meta.slice(parents).split(" ");
  if (parents === 0 || path === "" || fields.length !== 2 * parents + 3) return null;
  const modes = fields.slice(0, parents + 1);
  const oids = fields.slice(parents + 1, 2 * parents + 2);
  const status = fields[2 * parents + 2];
  const sound = status.length === parents && STATUS.test(status) && modes.every((mode) => MODE.test(mode)) && oids.every((oid) => OBJECT_ID.test(oid));
  if (!sound) return null;
  const file = labelOf(path);
  const blob = NO_OBJECT.test(oids.at(-1)) ? null : oids.at(-1);
  return parents === 1 && status === "T" ? [{ file, blob: null }, { file, blob }] : [{ file, blob }];
}

export function parseNames(text) {
  const fields = text.split("\0");
  if (fields.pop() !== "") return null;
  if (fields.length % 2 === 1 && OBJECT_ID.test(fields[0])) fields.shift();
  if (fields.length % 2 === 1) return null;
  const blocks = [];
  for (let at = 0; at < fields.length; at += 2) {
    const entry = blocksOf(fields[at], fields[at + 1]);
    if (entry === null) return null;
    blocks.push(...entry);
  }
  return blocks;
}

export function pairParts(parts, text) {
  const blocks = parseNames(text);
  if (blocks === null || blocks.length !== parts.length) return null;
  return parts.map((part, index) => ({ ...part, ...blocks[index] }));
}
