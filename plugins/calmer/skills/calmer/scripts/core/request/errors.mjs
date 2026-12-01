import { EXIT } from "../output.mjs";

export class RateLimited extends Error {
  constructor(untilMs, { reason = "gate", resource = null } = {}) {
    super(`calmer: a rate limit holds ${reason === "pace" ? "write requests" : "every request"} until ${new Date(untilMs).toISOString()}`);
    this.name = "RateLimited";
    this.code = "rate_limited";
    this.exitCode = EXIT.notReady;
    this.untilMs = untilMs;
    this.reason = reason;
    this.resource = resource;
  }
}

export class StoreUnavailable extends Error {
  constructor(reason, message) {
    super(message);
    this.name = "StoreUnavailable";
    this.code = "store_unavailable";
    this.exitCode = EXIT.storeUnavailable;
    this.reason = reason;
  }
}

export class RequestFailed extends Error {
  constructor(message, { status = 0, requestId = null, verdict = "client" } = {}) {
    super(message);
    this.name = "RequestFailed";
    this.code = "request_failed";
    this.exitCode = verdict === "secondary" || verdict === "primary" ? EXIT.notReady : EXIT.error;
    this.status = status;
    this.requestId = requestId;
    this.verdict = verdict;
  }
}
