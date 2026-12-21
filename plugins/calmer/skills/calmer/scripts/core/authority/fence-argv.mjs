const RM_LONG = ["force", "interactive", "one-file-system", "no-preserve-root", "preserve-root", "recursive", "dir", "verbose", "progress", "presume-input-tty", "help", "version"];
const OWNERSHIP_LONG = ["changes", "dereference", "no-dereference", "from", "no-preserve-root", "preserve-root", "quiet", "silent", "reference", "recursive", "verbose", "help", "version"];

export const RM = Object.freeze({ long: RM_LONG, cluster: /^-[A-Za-z]*[rR][A-Za-z]*$/ });
export const OWNERSHIP = Object.freeze({ long: OWNERSHIP_LONG, cluster: /^-[A-Za-z]*R[A-Za-z]*$/ });

export const CANONICAL_PROGRAM = Object.freeze({ grm: "rm", srm: "rm", gmv: "mv", grmdir: "rmdir", gunlink: "unlink", gshred: "shred", gfind: "find", gchmod: "chmod", gchown: "chown", gchgrp: "chgrp", rmtrash: "trash", gtrash: "trash", gcp: "cp" });
export const GIO_VERBS = Object.freeze({ trash: "trash", remove: "unlink", move: "mv", rename: "mv" });

const LOCAL_URI = /^file:\/\/(?:localhost)?(?=\/)/;

export function fileOperand(word) {
  if (!LOCAL_URI.test(word)) return word;
  try {
    return decodeURIComponent(word.replace(LOCAL_URI, ""));
  } catch {
    return word;
  }
}

export const READ_ONLY_PROGRAMS = new Set(["grep", "egrep", "fgrep", "rg", "ls", "cat", "head", "tail", "wc", "file", "stat", "du", "md5", "md5sum", "shasum", "sha1sum", "sha256sum", "cksum", "test", "echo", "printf", "true", "false", "basename", "dirname", "readlink", "realpath", "diff", "cmp"]);

const RSYNC_FLAGS = new Set([
  "verbose", "quiet", "no-motd", "checksum", "archive", "recursive", "inc-recursive", "i-r", "no-inc-recursive", "no-i-r", "relative", "no-implied-dirs", "backup", "update", "inplace", "append", "append-verify",
  "dirs", "old-dirs", "old-d", "mkpath", "links", "copy-links", "copy-unsafe-links", "safe-links", "insecure-links", "munge-links", "copy-dirlinks", "keep-dirlinks", "hard-links", "perms", "executability",
  "acls", "xattrs", "owner", "group", "devices", "copy-devices", "write-devices", "specials", "drop-D", "times", "atimes", "open-noatime", "crtimes", "omit-dir-times", "omit-link-times", "super", "fake-super",
  "sparse", "preallocate", "dry-run", "whole-file", "no-whole-file", "no-W", "one-file-system", "existing", "ignore-non-existing", "ignore-existing", "remove-source-files", "remove-sent-files", "del", "delete",
  "delete-before", "delete-during", "delete-delay", "delete-after", "delete-excluded", "ignore-missing-args", "delete-missing-args", "ignore-errors", "force", "partial", "delay-updates", "prune-empty-dirs",
  "numeric-ids", "ignore-times", "size-only", "fuzzy", "compress", "cvs-exclude", "from0", "old-args", "secluded-args", "protect-args", "trust-sender", "blocking-io", "stats", "8-bit-output",
  "human-readable", "progress", "itemize-changes", "list-only", "fsync", "ipv4", "ipv6", "version", "help", "cache", "no-cache", "msgs2stderr", "daemon", "detach", "no-detach",
]);

const RSYNC_VALUED = new Set([
  "info", "debug", "stderr", "backup-dir", "suffix", "chmod", "confine-root", "checksum-choice", "cc", "block-size", "rsh", "rsync-path", "max-delete", "max-size", "min-size", "max-alloc", "partial-dir",
  "usermap", "groupmap", "chown", "timeout", "contimeout", "modify-window", "temp-dir", "compare-dest", "copy-dest", "link-dest", "compress-choice", "zc", "compress-level", "zl", "compress-threads", "zt",
  "skip-compress", "filter", "exclude", "exclude-from", "include", "include-from", "files-from", "copy-as", "address", "port", "sockopts", "outbuf", "remote-option", "out-format", "log-file",
  "log-file-format", "password-file", "early-input", "bwlimit", "stop-after", "stop-at", "time-limit", "write-batch", "only-write-batch", "read-batch", "protocol", "iconv", "checksum-seed", "config", "dparam",
]);

const RSYNC_NAMES = [...RSYNC_FLAGS, ...RSYNC_VALUED];
const RSYNC_SHORT_FLAGS = "vqcarRbudlLkKHpEAXogDtUNOJSnWxmyzCFIPshi80461V";
const RSYNC_SHORT_VALUED = "eBTfM@";
const RSYNC_DELETING = /^(?:del|delete(?:-[a-z-]+)?)$/;
const RSYNC_SOURCE_REMOVAL = /^remove-(?:source|sent)-files$/;

const longNameOf = (word) => word.slice(2).split("=")[0];
const beforeSeparator = (words) => (words.includes("--") ? words.slice(0, words.indexOf("--")) : words);

function resolveLong(name, known) {
  if (known.includes(name)) return name;
  const found = known.filter((entry) => entry.startsWith(name));
  return found.length === 1 ? found[0] : null;
}

export function mayRecurse(words, { long, cluster }) {
  return beforeSeparator(words).some((word) => {
    if (!word.startsWith("--")) return cluster.test(word);
    const resolved = resolveLong(longNameOf(word), long);
    return resolved === null || resolved === "recursive";
  });
}

const CP_NOT_RECURSIVE = ["attributes-only", "backup", "context", "copy-contents", "debug", "dereference", "force", "help", "interactive", "link", "no-clobber", "no-dereference", "no-preserve", "no-target-directory", "one-file-system", "parents", "preserve", "reflink", "remove-destination", "sparse", "strip-trailing-slashes", "suffix", "symbolic-link", "target-directory", "update", "verbose", "version"];
const CP_LONG = [...CP_NOT_RECURSIVE, "recursive"];

export const CP = Object.freeze({ long: CP_LONG, cluster: /^-[A-Za-z]*[rRa][A-Za-z]*$/ });

function copyDirectory(words, at) {
  const word = words[at];
  if (word.startsWith("--")) return word.includes("=") ? word.slice(word.indexOf("=") + 1) : words[at + 1];
  const letters = [...word.slice(1)];
  const valued = letters.indexOf("t");
  return valued === letters.length - 1 ? words[at + 1] : letters.slice(valued + 1).join("");
}

export function copyDestinations(words) {
  const operands = [];
  const directories = [];
  let ended = false;
  for (let at = 0; at < words.length; at += 1) {
    const word = words[at];
    if (ended || word === "-" || !word.startsWith("-")) operands.push(word);
    else if (word === "--") ended = true;
    else if (word.startsWith("--")) {
      const name = resolveLong(longNameOf(word), CP_LONG);
      if (name === "target-directory") directories.push(copyDirectory(words, at));
      if ((name === "target-directory" || name === "suffix") && !word.includes("=")) at += 1;
    } else {
      const letters = [...word.slice(1)];
      const valued = letters.findIndex((letter) => letter === "t" || letter === "S");
      if (valued >= 0 && letters[valued] === "t") directories.push(copyDirectory(words, at));
      if (valued >= 0 && valued === letters.length - 1) at += 1;
    }
  }
  const named = directories.filter((directory) => directory !== undefined);
  return named.length > 0 ? named : operands.slice(-1);
}

function rsyncLong(name) {
  const found = RSYNC_NAMES.includes(name) ? [name] : RSYNC_NAMES.filter((entry) => entry.startsWith(name));
  const kinds = new Set(found.map((entry) => (RSYNC_VALUED.has(entry) ? "valued" : "flag")));
  const negated = name.startsWith("no-") && RSYNC_NAMES.includes(name.slice(3));
  return { found, kind: negated ? "flag" : kinds.size === 1 ? [...kinds][0] : null };
}

function skipsRsyncCluster(word) {
  const letters = [...word.slice(1)];
  const valued = letters.findIndex((letter) => RSYNC_SHORT_VALUED.includes(letter));
  const strange = letters.slice(0, valued < 0 ? letters.length : valued).some((letter) => !RSYNC_SHORT_FLAGS.includes(letter));
  return { strange, takesNext: valued >= 0 && valued === letters.length - 1 };
}

export function readRsync(words) {
  const operands = [];
  const found = { operands, unknown: false, deleting: false, removesSources: false };
  let ended = false;
  for (let at = 0; at < words.length; at += 1) {
    const word = words[at];
    if (ended || word === "-" || !word.startsWith("-")) operands.push(word);
    else if (word === "--") ended = true;
    else if (word.startsWith("--")) {
      const name = longNameOf(word);
      const { found: names, kind } = rsyncLong(name);
      found.deleting ||= RSYNC_DELETING.test(name) || (names.length > 0 && names.every((entry) => RSYNC_DELETING.test(entry)));
      found.removesSources ||= RSYNC_SOURCE_REMOVAL.test(name) || (names.length > 0 && names.every((entry) => RSYNC_SOURCE_REMOVAL.test(entry)));
      if (kind === null) found.unknown = true;
      else if (kind === "valued" && !word.includes("=")) at += 1;
    } else {
      const { strange, takesNext } = skipsRsyncCluster(word);
      found.unknown ||= strange;
      if (takesNext) at += 1;
    }
  }
  return found;
}
