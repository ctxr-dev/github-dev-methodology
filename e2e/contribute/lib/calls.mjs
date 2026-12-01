const READS = new Set(["GET", "HEAD"]);

export const isWrite = (entry) => entry.kind === "api" && (entry.graphql === null ? !READS.has(entry.method) : entry.graphql.type === "mutation");

export const describeCall = (entry) => (entry.graphql === null ? `${entry.method} ${entry.path}` : `graphql ${entry.graphql.type} ${entry.graphql.operation}`);

export const writesOf = (world) => world.calls().filter(isWrite);

export const writesTo = (world, method, path) => writesOf(world).filter((entry) => entry.method === method && entry.path === path);

export const writeNames = (world) => writesOf(world).map(describeCall);

export const callsTo = (world, pattern) => world.calls().filter((entry) => entry.kind === "api" && pattern.test(entry.path ?? ""));

export function leaves(value, out = []) {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach((item) => leaves(item, out));
  else if (value !== null && typeof value === "object") Object.values(value).forEach((item) => leaves(item, out));
  return out;
}

export const postedTexts = (world) => writesOf(world).flatMap((entry) => leaves(entry.body));
