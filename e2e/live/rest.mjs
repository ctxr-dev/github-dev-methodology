const parsed = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

export const firstLine = (text) => String(text).trim().split("\n")[0].slice(0, 240);

export function restCall(gh) {
  return (method, path, body) => {
    const withBody = body !== undefined;
    const result = gh(["api", "-X", method, ...(withBody ? ["--input", "-"] : []), path], withBody ? { input: JSON.stringify(body) } : {});
    const ok = result.status === 0;
    return { ok, status: result.status, data: ok ? parsed(result.stdout) : null, text: ok ? "" : `${result.stderr} ${result.stdout}`.trim() };
  };
}
