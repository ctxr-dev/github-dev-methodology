const REGEX_AFTER = new Set(["", "(", ",", "=", ":", "[", "!", "&", "|", "?", "{", "}", ";", "+", "-", "*", "%", "<", ">", "~", "^"]);
const KEYWORDS_BEFORE_REGEX = new Set(["return", "typeof", "case", "in", "of", "delete", "void", "throw", "new", "else", "do", "yield", "await"]);
const WORD = /[A-Za-z0-9_$]/;

export function findComments(source) {
  const found = [];
  const stack = [];
  let index = 0;
  let line = 1;
  let depth = 0;
  let previous = "";
  let inTemplate = false;
  const at = (offset = 0) => source[index + offset];

  if (source.startsWith("#!")) while (index < source.length && at() !== "\n") index += 1;

  const skipRegex = () => {
    let inClass = false;
    index += 1;
    while (index < source.length && at() !== "\n") {
      if (at() === "\\") index += 1;
      else if (at() === "[") inClass = true;
      else if (at() === "]") inClass = false;
      else if (at() === "/" && !inClass) break;
      index += 1;
    }
    index += 1;
    while (index < source.length && WORD.test(at())) index += 1;
    previous = "r";
  };

  const skipString = (quote) => {
    index += 1;
    while (index < source.length && at() !== quote && at() !== "\n") index += at() === "\\" ? 2 : 1;
    index += 1;
    previous = "s";
  };

  const scanTemplate = () => {
    while (index < source.length) {
      if (at() === "\n") line += 1;
      if (at() === "\\") index += 2;
      else if (at() === "`") {
        index += 1;
        inTemplate = false;
        previous = "t";
        return;
      } else if (at() === "$" && at(1) === "{") {
        stack.push(depth);
        depth += 1;
        index += 2;
        inTemplate = false;
        previous = "{";
        return;
      } else index += 1;
    }
  };

  while (index < source.length) {
    if (inTemplate) {
      scanTemplate();
      continue;
    }
    const char = at();
    if (char === "\n") {
      line += 1;
      index += 1;
    } else if (/\s/.test(char)) index += 1;
    else if (char === "/" && at(1) === "/") {
      const end = source.indexOf("\n", index);
      found.push({ line, text: source.slice(index, end < 0 ? source.length : end) });
      index = end < 0 ? source.length : end;
    } else if (char === "/" && at(1) === "*") {
      const end = source.indexOf("*/", index + 2);
      const stop = end < 0 ? source.length : end + 2;
      found.push({ line, text: source.slice(index, stop) });
      line += source.slice(index, stop).split("\n").length - 1;
      index = stop;
    } else if (char === '"' || char === "'") skipString(char);
    else if (char === "`") {
      index += 1;
      inTemplate = true;
    } else if (char === "/") {
      if (REGEX_AFTER.has(previous) || KEYWORDS_BEFORE_REGEX.has(previous)) skipRegex();
      else {
        previous = "/";
        index += 1;
      }
    } else if (WORD.test(char)) {
      const start = index;
      while (index < source.length && WORD.test(at())) index += 1;
      previous = source.slice(start, index);
    } else {
      if (char === "{") depth += 1;
      if (char === "}") {
        depth -= 1;
        if (stack.length > 0 && stack[stack.length - 1] === depth) {
          stack.pop();
          inTemplate = true;
        }
      }
      previous = char;
      index += 1;
    }
  }
  return found;
}
