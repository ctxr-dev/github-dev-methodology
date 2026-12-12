const BOT_SUFFIX = "[bot]";

const endsWithSuffix = (login) => login.toLowerCase().endsWith(BOT_SUFFIX);

export const botNamed = (login) => (endsWithSuffix(login) ? login : `${login}${BOT_SUFFIX}`);

export const teamNamed = (organization, slug) => (slug.includes("/") || typeof organization !== "string" || organization === "" ? slug : `${organization}/${slug}`);

export function identityOf(kind, name) {
  const lower = String(name).toLowerCase();
  return `${kind}:${kind === "bot" && endsWithSuffix(lower) ? lower.slice(0, -BOT_SUFFIX.length) : lower}`;
}
