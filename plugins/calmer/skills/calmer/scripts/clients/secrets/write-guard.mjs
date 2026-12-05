import { readFileSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { assertFixedTexts } from "../../core/launcher-contract.mjs";
import { isMaskToken } from "../../core/secrets/mask.mjs";

const TOKEN_SHAPE = /[A-Za-z0-9_.-]{0,8}\*{4}\.\.\.(?:\(\d+\))?/g;
const SHELL_WRITE = /(?:>|\btee\b|\bsed\s+-[A-Za-z]*i|\bdd\b|\binstall\b|\bcp\b|\bmv\b|\.write|\bwriteFile|\bopen\()/;
const FILE_TOOLS = new Set(["write", "edit", "multiedit"]);
const WRITE_LABEL = "write a Calmer mask token";

const WORDING = Object.freeze({
  deny: (n) => `write-mask-token: This write is blocked: it adds ${n} Calmer mask token(s) that the file does not hold now. A mask token stands for a secret that Calmer hid, so writing it would replace the real value with a placeholder. Leave that part of the file as it is.`,
  file: (n) => `write-mask-token-new: Create a file that holds ${n} Calmer mask token(s)? A mask token stands for a secret that Calmer hid, so the file would hold a placeholder, not the real value. Continue?`,
  shell: (n) => `write-mask-token-shell: Run a command that writes ${n} Calmer mask token(s)? A mask token stands for a secret that Calmer hid, so the file would hold a placeholder, not the real value. Continue?`,
});

assertFixedTexts(Object.fromEntries(Object.entries(WORDING).map(([name, text]) => [name, text(99)])));

export const tokensIn = (text) => [...new Set((String(text).match(TOKEN_SHAPE) ?? []).filter(isMaskToken))];

function changesOf(input) {
  if (typeof input?.content === "string") return { added: [input.content], removed: [], replaces: true };
  const pairs = (Array.isArray(input?.edits) ? input.edits : [input]).filter((edit) => typeof edit?.new_string === "string");
  return pairs.length === 0 ? null : { added: pairs.map((edit) => edit.new_string), removed: pairs.map((edit) => String(edit.old_string ?? "")), replaces: false };
}

function diskOf(path, read) {
  try {
    return { exists: true, text: String(read(path, "utf8")) };
  } catch (error) {
    return { exists: error?.code !== "ENOENT", text: "" };
  }
}

const absolute = (path, cwd) => (typeof path !== "string" || path === "" ? null : isAbsolute(path) ? resolve(path) : isAbsolute(String(cwd)) ? resolve(cwd, path) : null);

function judgeFile({ call, payload, read }) {
  const changes = FILE_TOOLS.has(String(call.tool).toLowerCase()) ? changesOf(payload?.tool_input) : null;
  const path = absolute(call.paths?.[0], call.cwd);
  if (changes === null || path === null) return null;
  const disk = diskOf(path, read);
  const known = new Set(tokensIn([disk.text, ...changes.removed].join("\n")));
  const fresh = changes.added.flatMap(tokensIn).filter((token) => !known.has(token));
  if (fresh.length === 0) return null;
  return !disk.exists && changes.replaces
    ? { d: "ask", r: WORDING.file(fresh.length), rule: "write-mask-token-new", label: WRITE_LABEL }
    : { d: "deny", r: WORDING.deny(fresh.length) };
}

function judgeShell(call) {
  if (typeof call.text !== "string" || !SHELL_WRITE.test(call.text)) return null;
  const found = tokensIn(call.text);
  return found.length === 0 ? null : { d: "ask", r: WORDING.shell(found.length), rule: "write-mask-token-shell", label: WRITE_LABEL };
}

export function judgeWrite({ call, payload, read = readFileSync }) {
  if (call.kind === "file") return judgeFile({ call, payload, read });
  return call.kind === "shell" ? judgeShell(call) : null;
}
