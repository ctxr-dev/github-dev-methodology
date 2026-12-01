export const RETRY_AFTER_MS = 2000;
export const SPACING_MS = 1000;
export const SPACING_AFTER_STRIKE_MS = 2 * SPACING_MS;
export const JITTER_MS = 400;
const LOGIN_LOOKUP = "api user";

const stamped = (call) => Number.isFinite(call.dispatched) && Number.isFinite(call.returned);
const byDispatch = (a, b) => a.dispatched - b.dispatched;

export function violationsOf({ calls, limited }) {
  const unstamped = calls.filter((call) => !stamped(call));
  if (unstamped.length > 0) return [`${unstamped.length} of ${calls.length} calls carry no dispatch stamp from the product`];
  const violations = [];
  const gateStart = limited.returned + JITTER_MS;
  const gateEnd = limited.returned + RETRY_AFTER_MS - JITTER_MS;
  const held = calls.filter((entry) => entry !== limited && entry.argv !== LOGIN_LOOKUP);
  for (const call of held.filter((entry) => entry.dispatched >= gateStart && entry.dispatched <= gateEnd)) {
    violations.push(`${call.operation ?? call.argv} was sent ${call.dispatched - limited.returned} ms after the secondary limit came back, inside its ${RETRY_AFTER_MS} ms gate`);
  }
  const writes = calls.filter((entry) => entry.write).sort(byDispatch);
  for (let at = 1; at < writes.length; at += 1) {
    const gap = writes[at].dispatched - writes[at - 1].dispatched;
    if (gap < SPACING_MS - JITTER_MS) violations.push(`writes ${at - 1} and ${at} were sent ${gap} ms apart, under the ${SPACING_MS} ms spacing`);
  }
  const after = writes.filter((entry) => entry.dispatched > limited.returned);
  if (after.length < 2) return [...violations, `only ${after.length} write${after.length === 1 ? " was" : "s were"} sent after the limit, so the doubled spacing was not exercised`];
  const span = after.at(-1).dispatched - after[0].dispatched;
  const needed = (after.length - 1) * SPACING_AFTER_STRIKE_MS - JITTER_MS;
  if (span < needed) violations.push(`the ${after.length} writes after the limit spanned ${span} ms, under the ${needed} ms that the doubled spacing needs`);
  return violations;
}
