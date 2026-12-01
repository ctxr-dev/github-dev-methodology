import { maskResult } from "./secret-hooks.mjs";
import { noteIgnoredProbe } from "./probe.mjs";

export async function resultOut({ client, event, payload, adapter, ports }) {
  if (ports.home !== null) await noteIgnoredProbe({ home: ports.home, client, callId: payload.tool_use_id });
  if (ports.switches.secrets.active === true) return {};
  const masked = await maskResult({ client, event, payload, ports });
  return adapter.resultOutput(masked, event);
}
