import { relative } from "node:path";

const SETTLED = new Set(["test:pass", "test:fail"]);

export default async function* skipReporter(source) {
  for await (const { type, data } of source) {
    if (!SETTLED.has(type)) continue;
    const reason = data.skip ?? data.todo;
    if (reason === undefined || reason === false) continue;
    const file = typeof data.file === "string" ? relative(process.cwd(), data.file) : null;
    yield `${JSON.stringify({ test: data.name, file, message: String(reason) })}\n`;
  }
}
