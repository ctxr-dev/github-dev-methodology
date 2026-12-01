import { fail, ok, warn } from "../doctor/lines.mjs";

const FIRST_LINE = 160;
const FINGERPRINT_SHOWN = 12;

const switchWord = (on) => (on ? "on" : "off");
const firstLine = (error) => String(error?.message ?? error).split("\n")[0].slice(0, FIRST_LINE);

function methodsLine(facts) {
  const methods = facts.mergeMethods.length === 0 ? "none" : facts.mergeMethods.join(", ");
  const text = `merge methods on: ${methods}; auto-merge ${switchWord(facts.autoMerge)}; delete branch on merge ${switchWord(facts.deleteBranchOnMerge)}`;
  return facts.mergeMethods.length === 0 ? warn("change-host.merge-methods", text) : ok("change-host.merge-methods", text);
}

function requiredLine(facts) {
  const approvals = facts.requiredApprovals === 0 ? "no approval" : `${facts.requiredApprovals} ${facts.requiredApprovals === 1 ? "approval" : "approvals"}`;
  const checks = facts.requiredChecks.length === 0 ? "no check" : `the ${facts.requiredChecks.length === 1 ? "check" : "checks"} ${facts.requiredChecks.join(", ")}`;
  return ok("change-host.required", `${facts.branch} needs ${approvals} and ${checks}`);
}

function bypassLine(facts) {
  if (facts.bypass.length === 0) return ok("change-host.bypass", `no ruleset applies to ${facts.branch}, so there is nothing to bypass`);
  const open = facts.bypass.filter((value) => value !== "never");
  if (open.length === 0) return ok("change-host.bypass", `your account cannot bypass the rules of ${facts.branch}`);
  return warn("change-host.bypass", `your account can bypass the rules of ${facts.branch} (${open.join(", ")}); Calmer never uses a bypass`);
}

const queueLine = (facts) => ok("change-host.queue", `merge queue: ${facts.queue}`);
const fingerprintLine = (facts) => ok("change-host.fingerprint", `governance fingerprint ${facts.fingerprint.slice(0, FINGERPRINT_SHOWN)}`);

export async function governanceChecks({ governance = null }) {
  if (typeof governance?.read !== "function") return [];
  try {
    const facts = await governance.read();
    return [methodsLine(facts), requiredLine(facts), bypassLine(facts), queueLine(facts), fingerprintLine(facts)];
  } catch (error) {
    return [fail("change-host.governance", `the rules of this repository could not be read: ${firstLine(error)}; the stored fingerprint was not changed`)];
  }
}

export const doctorChecks = (ports) => governanceChecks({ governance: ports.governance ?? null });
