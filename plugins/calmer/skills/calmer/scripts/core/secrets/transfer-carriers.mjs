const PATH_FLAGS = { curl: ["-T", "--upload-file", "-K", "--config"], wget: ["--post-file", "--body-file"] };
const FORM_FLAGS = ["-F", "--form"];
const unquote = (name) => name.replace(/^"(.*)"$/, "$1");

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
