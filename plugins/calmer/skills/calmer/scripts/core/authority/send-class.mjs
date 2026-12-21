import { credentialTexts, readsLoginTokenBlind } from "./credential-carriers.mjs";
import { askFinding } from "./decide-unresolved.mjs";
import { guard } from "./guard-store.mjs";
import { mcpTierOf, mcpTiers } from "./hook-data.mjs";
import { holdsProgramText } from "./interpreters.mjs";
import { hostSendRows } from "./lock-classify.mjs";
import { TERMINAL_LINE, denyReason, framed } from "./reason-text.mjs";
import { matchSendForm, unlocatedVerb } from "./send-forms.mjs";

const SCAN_TIERS = [1, 2];
const NETWORK_DEVICE = /^\/dev\/(?:tcp|udp)\//;
const TOO_LARGE = "this text is too large or too slow to check before it is sent: shorten it and send it again";
const CARRIER = "this text comes from a place that cannot be read here: put it in a file and send the file, or ask the user";
const CANNOT_CHECK = "Calmer could not check this text for secrets, so nothing was sent";

const blocked = (rule, trigger, unit) => ({ decision: "deny", rule, reason: denyReason(rule, "This send", trigger), unit });

export const cannotCheck = (unit) => blocked("send-cannot-check", CANNOT_CHECK, unit);

function wordsOf(segment, command) {
  if (command?.tool === "git") return ["git", command.verb ?? "", ...command.args.map((word) => word.value)];
  return [segment.program?.name ?? "", ...segment.words.slice(1).map((word) => word.value)];
}

export function sendSegments(unit, context) {
  if (unit.call === null) return [];
  const forms = guard().sendForms.forms;
  const found = [];
  for (const segment of unit.call.segments) {
    const readings = segment.commands.filter((command) => command.tool === "git");
    const candidates = [wordsOf(segment, null), ...readings.map((command) => wordsOf(segment, command))];
    const matched = new Map();
    for (const words of candidates) {
      const match = matchSendForm(words, forms);
      if (match !== null) matched.set(match.id, match);
    }
    for (const match of matched.values()) found.push({ unit, segment, form: match });
  }
  for (const segment of unit.call.segments) if (segment.redirects.some((redirect) => NETWORK_DEVICE.test(redirect.target?.value ?? ""))) found.push({ unit, segment, form: { id: "network-device", class: "network" } });
  for (const entry of hostSendRows(unit, context)) found.push({ unit, segment: entry.segment, form: { id: entry.row.id, class: entry.class } });
  return found;
}

export function probesVerb(unit) {
  if (unit.call === null) return false;
  const forms = guard().sendForms.forms;
  return unit.call.segments.some((segment) => unlocatedVerb(wordsOf(segment, null), forms));
}

const requestText = (unit, send) => (unit.assigned?.length > 0 ? `${[...unit.assigned, ...send.segment.words.map((word) => word.raw)].join(" ")}\n${unit.call.text}` : unit.call.text);

async function scan(context, request) {
  if (typeof context.outbound !== "function") return null;
  try {
    return (await context.outbound(request)) ?? { kind: "error" };
  } catch {
    return { kind: "error" };
  }
}

const codexOf = (rule, text) => (text === undefined ? {} : { codexReason: framed(rule, text) });

function mapVerdict(verdict, send) {
  const unit = send.unit;
  switch (verdict.kind) {
    case "clean":
      return [];
    case "anchored":
      return [verdict.reason === undefined ? blocked("send-secret", "it holds text that looks like a secret", unit) : { decision: "deny", rule: "send-secret", reason: framed("send-secret", verdict.reason), unit }];
    case "contextual":
      return [askFinding("send-contextual", "send text that may hold a secret", verdict.reason ?? "Send this text? It may hold a secret, but Calmer is not sure. Continue?", unit, codexOf("send-contextual", verdict.codexReason))];
    case "unresolved":
      return [askFinding("send-unresolved-carrier", "send text from an unreadable place", verdict.reason ?? `${CARRIER}.`, unit, codexOf("send-unresolved-carrier", verdict.codexReason ?? `${CARRIER}. ${TERMINAL_LINE}.`))];
    case "too-large":
      return [blocked("send-too-large", TOO_LARGE, unit)];
    default:
      return send.class === "local" ? [] : [cannotCheck(unit)];
  }
}

export async function sendFindings(units, context) {
  const found = [];
  for (const unit of units) {
    const sends = sendSegments(unit, context);
    for (const send of sends) {
      const request = { class: send.form.class, id: send.form.id, text: requestText(unit, send), tiers: SCAN_TIERS, unit: unit.id };
      const verdict = await scan(context, request);
      if (verdict !== null) found.push(...mapVerdict(verdict, { class: send.form.class, unit: unit.id }));
    }
    if (probesVerb(unit)) {
      const verdict = await scan(context, { class: "publish", id: "unlocated-verb", text: unit.call.text, tiers: SCAN_TIERS, unit: unit.id });
      if (verdict?.kind === "anchored") found.push(...mapVerdict(verdict, { class: "publish", unit: unit.id }));
    }
    if (holdsProgramText(unit) && typeof unit.text === "string") {
      const verdict = await scan(context, { class: "mcp", id: "mcp", name: "interpreter-text", fields: { text: unit.text }, tiers: SCAN_TIERS, unit: unit.id });
      if (verdict !== null) found.push(...mapVerdict(verdict, { class: "mcp", unit: unit.id }));
    }
    const carried = credentialTexts(unit, sends.length > 0);
    if (carried.length > 0) {
      const verdict = await scan(context, { class: "mcp", id: "credential-carrier", name: "credential-carrier", fields: { text: carried.join("\n") }, tiers: SCAN_TIERS, unit: unit.id });
      if (verdict !== null) found.push(...mapVerdict(verdict, { class: "mcp", unit: unit.id }));
    }
    if (readsLoginTokenBlind(unit)) found.push(...mapVerdict({ kind: "unresolved" }, { class: "mcp", unit: unit.id }));
  }
  return found;
}

const nameOf = (call) => (typeof call.name === "string" ? call.name : "");

export async function mcpSendFindings(call, context) {
  const name = nameOf(call);
  const verdict = await scan(context, { class: "mcp", id: "mcp", name, fields: call.fields ?? {}, tiers: mcpTiers(name, guard().mcpWriteTools) });
  return verdict === null ? [] : mapVerdict(verdict, { class: "mcp", unit: null });
}

export async function mcpFindings(call, context) {
  const found = [];
  if (mcpTierOf(nameOf(call), guard().mcpWriteTools) === "write") found.push(askFinding("ask-mcp-write", "call a tool that writes", "Call a tool that writes? It can change something outside this computer. Continue?"));
  found.push(...(await mcpSendFindings(call, context)));
  return found;
}
