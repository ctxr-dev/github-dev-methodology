const SEPARATORS = new Set([";", "|", "\n", "(", ")"]);
const SHELLS = new Set(["bash", "zsh", "sh", "dash", "ksh"]);
const WRAPPERS = new Set(["env", "command", "exec", "nohup", "time", "sudo", "timeout", "nice"]);
const ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;
const MAX_DEPTH = 6;

function substitutionEnd(line, start) {
  let depth = 1;
  for (let index = start; index < line.length; index += 1) {
    if (line[index] === "(") depth += 1;
    if (line[index] === ")") depth -= 1;
    if (depth === 0) return index;
  }
  return line.length;
}

function heredocWord(line, from) {
  const match = /^-?[ \t]*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\1/.exec(line.slice(from));
  return match === null ? null : { word: match[2], end: from + match[0].length - 1 };
}

function skipBodies(line, start, words) {
  let position = start;
  for (const word of words) {
    while (position < line.length) {
      const newline = line.indexOf("\n", position);
      const text = line.slice(position, newline < 0 ? line.length : newline);
      position = newline < 0 ? line.length : newline + 1;
      if (text.trim() === word) break;
    }
  }
  return position;
}

function scan(line) {
  const commands = [];
  const inner = [];
  let words = [];
  let redirects = [];
  let word = null;
  let redirect = null;
  let quote = null;
  const pending = [];
  const add = (text) => {
    word = (word ?? "") + text;
  };
  const closeWord = () => {
    if (word === null) return;
    if (redirect === "write" || (redirect === "dup" && !/^\d+-?$/.test(word))) redirects.push(word);
    else if (redirect === null) words.push(word);
    redirect = null;
    word = null;
  };
  const closeCommand = () => {
    closeWord();
    if (words.length > 0 || redirects.length > 0) commands.push({ words, redirects });
    words = [];
    redirects = [];
    redirect = null;
  };
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    const next = line[index + 1];
    if (quote === "'") {
      if (char === "'") quote = null;
      else add(char);
    } else if (char === "\\") {
      add(next ?? "");
      index += 1;
    } else if (char === "$" && next === "(") {
      const end = substitutionEnd(line, index + 2);
      inner.push(line.slice(index + 2, end));
      add(line.slice(index, end + 1));
      index = end;
    } else if (char === "`") {
      const end = line.indexOf("`", index + 1);
      const stop = end < 0 ? line.length : end;
      inner.push(line.slice(index + 1, stop));
      add(line.slice(index, stop + 1));
      index = stop;
    } else if (quote === '"') {
      if (char === '"') quote = null;
      else add(char);
    } else if (char === "'" || char === '"') {
      quote = char;
      word ??= "";
    } else if (char === "<" && next === "<") {
      closeWord();
      const heredoc = heredocWord(line, index + 2);
      if (heredoc !== null) pending.push(heredoc.word);
      index = heredoc === null ? index + 1 : heredoc.end;
    } else if (char === ">" || char === "<" || (char === "&" && next === ">")) {
      if (word !== null && /^\d+$/.test(word)) word = null;
      closeWord();
      redirect = char === "<" ? "read" : "write";
      if (char === ">" && next === "&") redirect = "dup";
      if (char === "&") index += 1;
      if ([">", "|", "&"].includes(line[index + 1])) index += 1;
    } else if (char === "&" || SEPARATORS.has(char)) {
      closeCommand();
      if ((char === "&" || char === "|") && next === char) index += 1;
      if (char === "\n" && pending.length > 0) index = skipBodies(line, index + 1, pending.splice(0)) - 1;
    } else if (/\s/.test(char)) closeWord();
    else add(char);
  }
  closeCommand();
  return { commands, inner };
}

function stripWrappers(words) {
  let rest = [...words];
  for (let guard = 0; guard < MAX_DEPTH; guard += 1) {
    while (rest.length > 0 && ASSIGNMENT.test(rest[0])) rest = rest.slice(1);
    const name = rest[0]?.split("/").at(-1);
    if (!WRAPPERS.has(name)) return rest;
    rest = rest.slice(1);
    while (rest.length > 0 && (rest[0].startsWith("-") || ASSIGNMENT.test(rest[0]) || (name === "timeout" && /^\d+[smhd]?$/.test(rest[0])))) rest = rest.slice(1);
  }
  return rest;
}

function scriptOf(argv) {
  const name = argv[0]?.split("/").at(-1);
  if (name === "eval") return argv.slice(1).join(" ");
  if (!SHELLS.has(name)) return null;
  const flag = argv.findIndex((word, index) => index > 0 && /^-[a-z]*c[a-z]*$/.test(word));
  return flag < 0 ? null : (argv[flag + 1] ?? null);
}

function expand(line, depth) {
  if (depth > MAX_DEPTH) return [];
  const { commands, inner } = scan(line);
  const found = commands.map((command) => ({ argv: stripWrappers(command.words), redirects: command.redirects }));
  for (const text of inner) found.push(...expand(text, depth + 1));
  for (const command of [...found]) {
    const script = scriptOf(command.argv);
    if (script !== null) found.push(...expand(script, depth + 1));
  }
  return found.filter((command) => command.argv.length > 0 || command.redirects.length > 0);
}

export const simpleCommands = (line) => expand(String(line), 0);
