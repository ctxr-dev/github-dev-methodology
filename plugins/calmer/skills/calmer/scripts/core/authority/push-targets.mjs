const SUBTREE_VALUED = new Set(["-P", "--prefix", "-b", "--branch", "--onto", "-m", "--message", "--annotate"]);
const SUBTREE_PLAIN = new Set(["-q", "--quiet", "-d", "--debug", "--rejoin", "--squash", "--ignore-joins", "-S", "--gpg-sign"]);
const SUBTREE_GLUED = /^(?:--(?:prefix|branch|onto|message|annotate|gpg-sign)=|-[PbmS])/;
const WHOLE_REPOSITORY = ["all", "mirror", "tags", "follow-tags", "prune", "stdin"];
const UNREAD = Object.freeze({ operands: [], readable: false });

const named = (command, names) => command.options.some((option) => names.some((name) => option.names.includes(name) || option.base === name));

function subtreeTargets(words) {
  const operands = [];
  for (let at = words.indexOf("push") + 1; at > 0 && at < words.length; at += 1) {
    const word = words[at];
    if (SUBTREE_VALUED.has(word)) at += 1;
    else if (!word.startsWith("-")) operands.push(word);
    else if (!SUBTREE_PLAIN.has(word) && !SUBTREE_GLUED.test(word)) return UNREAD;
  }
  return operands.length === 2 ? { operands, readable: true } : UNREAD;
}

export function pushTargets(command) {
  if (command.verb === "subtree") return subtreeTargets(command.args.map((word) => word.value));
  if (named(command, WHOLE_REPOSITORY)) return UNREAD;
  return { operands: command.operands.map((word) => word.value), readable: true };
}
