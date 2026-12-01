export const RUNNERS = Object.freeze(["node", "npm", "pnpm", "calmer", "make", "pytest", "go"]);
export const MANUAL_KINDS = Object.freeze(["visual", "external", "judgement"]);
export const MAX_SCENARIOS = 5;
export const MAX_COMMAND_ITEMS = 10;
export const MAX_MANUAL_RATIO = 1 / 3;

export const finding = (id, severity, message, fix) => Object.freeze({ id, severity, message, fix });
export const fail = (id, message, fix) => finding(id, "fail", message, fix);
export const warn = (id, message, fix) => finding(id, "warn", message, fix);
export const clip = (text, limit = 80) => (String(text).length > limit ? `${String(text).slice(0, limit)}...` : String(text));
