const escaped = (text) => JSON.stringify(text).slice(1, -1);

export const reached = (requests, text) => requests.some((entry) => entry.bodyText.includes(escaped(text)));

export const check = (name, ok, detail) => (ok ? { name, ok } : { name, ok, detail });
