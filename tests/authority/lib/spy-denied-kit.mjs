import { allLocks, hookWorld } from "../../launcher/lib/hook-world.mjs";
import { CLIENTS, PUSH, answerOf } from "./residue-kit.mjs";
import { SHELLS, pushRuns } from "./spy-shells.mjs";
import { spawnedAnswer, spawnedWorld } from "./spawned-hook.mjs";

export const withPush = (form) => form.replaceAll("@", PUSH);

export const ranBy = (form) => SHELLS.filter(([, shell]) => pushRuns(shell, form)).map(([label]) => label);

export async function allowed(t, forms) {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  const found = [];
  for (const [name, form] of Object.entries(forms)) {
    for (const client of CLIENTS) {
      const answer = await answerOf(world, client, form);
      if (answer.d === "allow") found.push(`${client}: ${name}`);
    }
  }
  return found;
}

export async function spawnedAllowed(t, forms) {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  const spawned = spawnedWorld(t, world);
  const found = [];
  for (const [name, form] of Object.entries(forms)) {
    for (const client of CLIENTS) if (spawnedAnswer(spawned, client, form).d === "allow") found.push(`${client}: ${name}`);
  }
  return found;
}

export function unrun(forms) {
  return Object.entries(forms).filter(([, form]) => ranBy(form).length === 0).map(([name]) => name);
}
