export const CLIENT_NAMES = Object.freeze({ claude: "Claude", codex: "Codex", omp: "OMP" });

export const clientName = (id) => CLIENT_NAMES[id] ?? String(id);

export function listWords(words) {
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

export const clock = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");

const UNITS = Object.freeze([["day", 86_400_000], ["hour", 3_600_000], ["minute", 60_000], ["second", 1000]]);

export function ago(ms, now) {
  const gap = Math.max(0, now - ms);
  const [name, size] = UNITS.find(([, size]) => gap >= size) ?? UNITS.at(-1);
  const count = Math.floor(gap / size);
  return `${count} ${name}${count === 1 ? "" : "s"} ago`;
}
