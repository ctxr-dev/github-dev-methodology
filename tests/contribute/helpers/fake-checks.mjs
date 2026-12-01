import { createHash } from "node:crypto";

const BOUND_KEYS = Object.freeze(["baseTip", "headSha", "forkLogin", "forkExists", "branch"]);

export function fakeChecks({ blocked = null } = {}) {
  const stored = new Map();
  const calls = [];
  const checkContribution = ({ facts }) => {
    calls.push({ name: "checkContribution", mode: facts.mode });
    return blocked === null ? { ok: true, lines: [] } : { ok: false, lines: [blocked] };
  };
  const contributePreview = async ({ repo, facts, checks }) => {
    const checked = checkContribution({ facts, checks });
    if (!checked.ok) return { ok: false, lines: checked.lines };
    const id = createHash("sha256").update(JSON.stringify([repo, facts])).digest("hex").slice(0, 16);
    const preview = { id, kind: "contribute-send", repo, ...facts };
    stored.set(id, preview);
    calls.push({ name: "contributePreview", id });
    return { ok: true, preview, lines: [`preview-id: ${id}`, `title: ${facts.title}`] };
  };
  const readSendPreview = ({ repo, id }) => {
    const preview = stored.get(id);
    if (preview === undefined) return { ok: false, message: `calmer: there is no preview ${id}` };
    return preview.repo === repo ? { ok: true, preview } : { ok: false, message: "calmer: the preview is refused (repo): it was made for another repository" };
  };
  const previewDrift = ({ preview, facts }) => BOUND_KEYS.filter((key) => preview[key] !== facts[key]);
  const sendPreviewLines = (preview) => [`preview-id: ${preview.id}`, `title: ${preview.title}`, `body: ${preview.body}`];
  const checkPrivateStrings = () => ({ ok: blocked === null, hits: blocked === null ? [] : [{ kind: "home-path", place: "text" }], lines: [] });
  const privateStringsReason = () => "calmer: the text holds a home-path in the text";
  return { calls, stored, checks: { checkContribution, contributePreview, readSendPreview, previewDrift, sendPreviewLines, checkPrivateStrings, privateStringsReason } };
}
