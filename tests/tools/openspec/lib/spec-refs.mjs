const CODE_SPAN = /`([^`\n]+)`/g;
const SAFE_SEGMENT = /^[A-Za-z0-9._@-]+$/;
const FILE_EXTENSION = /\.[A-Za-z][A-Za-z0-9]{0,7}$/;
const ROOT_FILE = /^[A-Za-z0-9_@-][A-Za-z0-9._@-]*\.(?:json|jsonl|md|mjs|cjs|js|ts|yml|yaml)$/;
const RELATIVE_SEGMENTS = new Set([".", ".."]);

function isRepoPath(path) {
  const directory = path.endsWith("/");
  const segments = (directory ? path.slice(0, -1) : path).split("/");
  const plain = segments.every((segment) => SAFE_SEGMENT.test(segment) && !RELATIVE_SEGMENTS.has(segment));
  if (!plain) return false;
  if (directory) return true;
  const last = segments[segments.length - 1];
  return segments.length > 1 ? FILE_EXTENSION.test(last) : ROOT_FILE.test(last);
}

function parseReference(span) {
  const hash = span.indexOf("#");
  const path = hash === -1 ? span : span.slice(0, hash);
  if (!isRepoPath(path)) return undefined;
  return { path, directory: path.endsWith("/"), fragment: hash === -1 ? "" : span.slice(hash + 1) };
}

export function referencesIn({ lines, fenced }) {
  const references = [];
  lines.forEach((text, index) => {
    if (fenced[index]) return;
    for (const [, span] of text.matchAll(CODE_SPAN)) {
      const reference = parseReference(span);
      if (reference) references.push({ ...reference, line: index + 1 });
    }
  });
  return references;
}
