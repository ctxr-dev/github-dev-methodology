import { readFileSync, statSync } from "node:fs";
import { BODY_CAP } from "../acceptance/parse.mjs";

export function readTextFile(path, { tooLong }) {
  const stat = statSync(path);
  if (!stat.isFile()) throw new Error("it is not a regular file");
  if (stat.size > BODY_CAP) throw new Error(tooLong);
  return readFileSync(path, "utf8");
}
