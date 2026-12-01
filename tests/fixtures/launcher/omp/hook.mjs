import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const shard = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "shard.json"), "utf8"));
const textOf = (payload) => payload.command_text ?? payload.tool_input?.command ?? payload.tool_input?.code ?? "";
const partsOf = (payload) => payload.tool_response.content.map((part) => part.text ?? "").join("");
const never = () => new Promise(() => undefined);

function result(payload) {
  const text = partsOf(payload);
  if (text === "THROW") throw new Error("masking blew up");
  if (text === "HANG") return never();
  if (!text.includes(shard.secret)) return { out: {} };
  return { out: { content: [{ type: "text", text: text.replaceAll(shard.secret, "[MASKED]") }], details: {}, isError: payload.tool_response.isError } };
}

export async function runHook({ event, payload }) {
  if (event === "SessionStart") return { out: { additionalContext: `banner for ${payload.session_id}` } };
  if (event === "PostToolUse") return result(payload);
  if (payload.tool_name === "ctl") return { d: "deny", r: "line\nbreak \u001b[31m \u00e9" };
  if (payload.tool_name === "boom") throw new Error("judging blew up");
  if (payload.tool_name === "slow") return never();
  if (payload.tool_name === "garbled") return { verdict: "maybe" };
  const text = textOf(payload);
  if (text.trim() === "calmer doctor") return { d: "allow", k: "doctor" };
  if (shard.forbidden.some((word) => text.includes(word))) return { d: "deny", r: "locked by the fixture" };
  if (text.includes("gh pr merge")) return payload.has_ui ? { d: "ask", r: "merge needs the owner" } : { d: "deny", r: "merge needs the owner: run it in a terminal" };
  return { d: "allow" };
}
