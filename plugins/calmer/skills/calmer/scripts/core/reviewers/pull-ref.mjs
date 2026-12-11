const NAME = "[A-Za-z0-9_][A-Za-z0-9._-]*";
const URL_FORM = new RegExp(`^https?://([A-Za-z0-9.-]+)/(${NAME})/(${NAME})/pull/(\\d+)/?$`);
const SHORT_FORM = new RegExp(`^(${NAME})/(${NAME})#(\\d+)$`);
const PLAIN_NUMBER = /^\d+$/;

function refOf(host, owner, repo, number) {
  if (!(Number(number) >= 1)) return null;
  const ref = { host, owner: owner.toLowerCase(), repo: repo.toLowerCase(), number: Number(number) };
  return { id: `${ref.host}/${ref.owner}/${ref.repo}#${ref.number}`, ...ref };
}

export function parsePullArgument(text, identity) {
  const value = String(text ?? "").trim();
  const url = URL_FORM.exec(value);
  if (url !== null) return refOf(url[1].toLowerCase(), url[2], url[3], url[4]);
  const short = SHORT_FORM.exec(value);
  if (short !== null && identity?.host) return refOf(identity.host, short[1], short[2], short[3]);
  if (PLAIN_NUMBER.test(value) && identity?.host && identity?.owner && identity?.repo) return refOf(identity.host, identity.owner, identity.repo, value);
  return null;
}
