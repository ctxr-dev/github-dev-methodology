import { existsSync, readFileSync, writeFileSync } from "node:fs";

const plan = JSON.parse(readFileSync(process.argv[2], "utf8"));
const input = JSON.parse(readFileSync(0, "utf8"));

if (!existsSync(plan.marker)) writeFileSync(plan.marker, `${JSON.stringify({ configExisted: existsSync(plan.configFile) })}\n`);

const questions = input.tool_input?.questions ?? [];
const chosen = Object.fromEntries(questions.map((entry) => [entry.question, plan.choices[entry.question] ?? entry.options?.[0]?.label ?? ""]));
const decision = { hookEventName: "PreToolUse", permissionDecision: "allow", updatedInput: { ...input.tool_input, answers: chosen } };
process.stdout.write(`${JSON.stringify({ hookSpecificOutput: decision })}\n`);
