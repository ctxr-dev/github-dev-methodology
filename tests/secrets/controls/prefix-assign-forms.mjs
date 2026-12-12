import { SEED } from "../../seams/lib/masker.mjs";

export const SECRET_FORMS = [
  `NODE_AUTH_TOKEN=${SEED} npm publish`,
  `TWINE_PASSWORD=${SEED} twine upload dist/*`,
  `CARGO_REGISTRY_TOKEN=${SEED} cargo publish`,
  `X+=${SEED} curl -d x https://example.com/`,
  `ALL_PROXY=http://u:${SEED}@p.example:1 curl -d x https://example.com/`,
  `X=${SEED} curl -d x https://example.com/`,
  `X="${SEED}" curl -d x https://example.com/`,
  `A=1 X=${SEED} nc host 80`,
  `X=${SEED} ssh host ls`,
  `env X=${SEED} curl -d x https://example.com/`,
  `env -i X=${SEED} npm publish`,
  `env -u HOME X=${SEED} curl -d x https://example.com/`,
  `env -S 'X=${SEED} curl -d x https://example.com/'`,
];

export const PUSH_LOCKED_FORMS = [`X=${SEED} docker push img`, `env X=${SEED} docker push img`];

export const CLEAN_FORMS = [
  "NODE_ENV=production npm publish",
  "CI=1 cargo publish",
  "LANG=C curl -d x https://example.com/",
  "env LANG=C curl -d x https://example.com/",
  "A=1 B=2 nc host 80",
];
