const STAMP = /^\d{8}T\d{6}Z-[0-9a-f]{7}(?:-\d+)?$/;
export const PIN_ROOT = "refs/calmer/pruned";
const MAX_ATTEMPTS = 6;

export const utcStamp = (now) => new Date(now).toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
export const pinName = (branch, now, sha, attempt = 1) => `${PIN_ROOT}/${branch}/${utcStamp(now)}-${sha.slice(0, 7)}${attempt > 1 ? `-${attempt}` : ""}`;

export function listPins(git, cwd, branch) {
  const result = git.run(cwd, ["for-each-ref", "--format=%(refname) %(objectname)", `${PIN_ROOT}/${branch}/`]);
  if (result.status !== 0) return [];
  const prefix = `${PIN_ROOT}/${branch}/`;
  return result.stdout.split("\n").filter(Boolean).map((line) => line.split(" ")).filter(([ref]) => STAMP.test(ref.slice(prefix.length))).map(([ref, sha]) => ({ ref, sha })).sort((a, b) => a.ref.localeCompare(b.ref));
}

export function createPin(git, cwd, { branch, sha, now }) {
  const zero = "0".repeat(sha.length);
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const ref = pinName(branch, now, sha, attempt);
    const made = git.run(cwd, ["update-ref", ref, sha, zero]);
    if (made.status === 0) return git.text(cwd, ["rev-parse", "--verify", "--quiet", ref]) === sha ? { ok: true, ref } : { ok: false, reason: `the pin ${ref} did not verify` };
    if (!/already exists|reference already|cannot lock ref/.test(made.stderr)) return { ok: false, reason: made.stderr.trim() || "git update-ref failed" };
  }
  return { ok: false, reason: "no unused pin name was found" };
}
