import { reviewDefaults } from "./defaults.mjs";
import { minutesFor } from "./minutes.mjs";

export function reviewSettings(read) {
  const defaults = reviewDefaults();
  const timeouts = read("review.timeout_min") ?? defaults.timeout_min;
  const configured = read("review.reviewers") ?? {};
  return {
    reviewers: Object.fromEntries(Object.entries(configured).filter(([, entry]) => entry !== null)),
    policy: {
      timeout_min: { bot: minutesFor(timeouts, "bot") ?? defaults.timeout_min.bot, check: minutesFor(timeouts, "check") ?? defaults.timeout_min.check },
      round_cap: read("review.round_cap") ?? defaults.round_cap,
      mode: read("review.mode") ?? defaults.mode,
    },
  };
}
