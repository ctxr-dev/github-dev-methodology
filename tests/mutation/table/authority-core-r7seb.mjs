const SEND_FORMS = "plugins/calmer/skills/calmer/assets/guard/send-forms.json";
const PROBE_TEST = "tests/authority/send-bucket-probe.test.mjs";
const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

const HIDDEN_VERB_DENIED = killer(PROBE_TEST, "R7-SE-5: a token in the file that rclone or gsutil sends is denied when the value of an option that the table does not know reads like a read verb, on Claude, Codex and OMP");
const PROBE_FREE_ROWS_NAMED = killer(PROBE_TEST, "R7-SE-5: every send form that has no probe is named here with the reason that no verb can hide in front of it");

export const rows = [
  { id: "m3382-the-bucket-sender-row-has-no-probe", mutant: "M3382", defect: "the bucket-senders row of the send forms has no probe, so rclone --user-agent ls copy tok.txt remote: and gsutil -u ls cp tok.txt gs://b/x take the value of an option that the row does not know for the read verb ls and the token in the file goes out unscanned", killedBy: [HIDDEN_VERB_DENIED, PROBE_FREE_ROWS_NAMED], edits: [swap(SEND_FORMS, '"when": [{"verbNotIn":["ls","lsd","lsl","lsjson","size","about","version"]}],\n      "probe": true,', '"when": [{"verbNotIn":["ls","lsd","lsl","lsjson","size","about","version"]}],')] },
  { id: "m3383-the-aws-payload-verbs-row-has-no-probe", mutant: "M3383", defect: "the aws-payload-verbs row of the send forms has no probe, so an aws call whose service or verb is hidden behind the value of an option that the row does not know is read as no send", killedBy: [PROBE_FREE_ROWS_NAMED], edits: [swap(SEND_FORMS, '"programs": ["aws"],\n      "probe": true,', '"programs": ["aws"],')] },
];
