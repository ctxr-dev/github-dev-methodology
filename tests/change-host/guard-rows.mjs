import { guardPatterns } from "../../plugins/calmer/skills/calmer/scripts/providers/github/guard/index.mjs";

const OPERATION_FORMS = ["graphql", "rest"];

export const operations = () => guardPatterns().filter((row) => OPERATION_FORMS.includes(row.form));
export const forms = () => guardPatterns().filter((row) => row.form === "gh");
