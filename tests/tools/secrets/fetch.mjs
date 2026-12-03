import { readFileSync } from "node:fs";
import { parseGithubTypes } from "./dataset.mjs";

const RAW = "https://raw.githubusercontent.com";
const API = "https://api.github.com";
const GITHUB_TYPES = `${RAW}/github/docs/main/src/secret-scanning/data/pattern-docs/fpt/public-docs.yml`;
const ROOT = new URL("../../../", import.meta.url);

const headers = () => ({ "user-agent": "calmer-secrets-refresh", ...(process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) });

async function text(url) {
  const response = await fetch(url, { headers: headers() });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response.text();
}

function readOwn(source) {
  const read = (path) => readFileSync(new URL(path, ROOT), "utf8");
  return { spdx: source.spdx, files: source.files.map((path) => ({ path, text: read(path) })), licence: read(source.licenceFile ?? "LICENSE"), notice: null };
}

export async function fetchSource(source) {
  if (source.own === true) return readOwn(source);
  const info = JSON.parse(await text(`${API}/repos/${source.repo}/license`));
  const at = `${RAW}/${source.repo}/${source.ref}`;
  const files = [];
  for (const path of source.files) files.push({ path, text: await text(`${at}/${path}`) });
  const licence = await text(`${at}/${source.licenceFile ?? "LICENSE"}`);
  const notice = source.noticeFile ? await text(`${at}/${source.noticeFile}`) : null;
  return { spdx: info.license?.spdx_id ?? null, files, licence, notice };
}

export async function fetchGithubTypes() {
  return parseGithubTypes(await text(GITHUB_TYPES));
}
