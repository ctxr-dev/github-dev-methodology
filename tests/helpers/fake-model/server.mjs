import { createServer } from "node:http";
import { anthropicError, anthropicMessage, anthropicSse } from "./anthropic.mjs";
import { openaiError, openaiResponse, openaiSse } from "./openai.mjs";
import { createRecorder } from "./recorder.mjs";
import { contextOf, hiddenHeaders, isAgentTurn } from "./turns.mjs";

const MODEL = "stub-model";
const BODY_LIMIT = 32 * 1024 * 1024;
const SIDE_TURN = Object.freeze({ text: "ok" });
const API_OF = { "/v1/messages": "anthropic", "/v1/responses": "openai" };
const BUILDERS = {
  anthropic: { reply: anthropicMessage, stream: anthropicSse, error: anthropicError },
  openai: { reply: openaiResponse, stream: openaiSse, error: openaiError },
};

function readBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > BODY_LIMIT) request.destroy(new Error("body too large"));
      else chunks.push(chunk);
    });
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });
}

const parse = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

function send(response, status, contentType, text) {
  response.writeHead(status, { "content-type": contentType });
  response.end(text);
}

const sendJson = (response, status, value) => send(response, status, "application/json", JSON.stringify(value));

export async function startFakeModel({ script }) {
  const recorder = createRecorder();
  let agentTurns = 0;
  let serial = 0;

  function answer(api, body, response) {
    const builders = BUILDERS[api];
    const agent = isAgentTurn(body);
    const turn = agent ? script(contextOf({ api, body, index: agentTurns })) : SIDE_TURN;
    if (agent) agentTurns += 1;
    serial += 1;
    const reply = builders.reply(turn, { model: body.model ?? MODEL, serial });
    if (body.stream === true) send(response, 200, "text/event-stream; charset=utf-8", builders.stream(reply));
    else sendJson(response, 200, reply);
    return 200;
  }

  const server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url, "http://127.0.0.1");
    const text = await readBody(request).catch(() => "");
    const body = text === "" ? null : parse(text);
    const entry = { method: request.method, path: pathname, headers: hiddenHeaders(request.headers), bodyText: text, body, status: 0 };
    recorder.add(entry);
    const api = API_OF[pathname];
    if (request.method === "GET" && pathname.endsWith("/models")) {
      entry.status = 200;
      sendJson(response, 200, { object: "list", data: [{ id: MODEL, object: "model" }], models: [] });
    } else if (api === undefined || request.method !== "POST") {
      entry.status = 404;
      sendJson(response, 404, { error: { type: "not_found", message: `the fake model has no route ${request.method} ${pathname}` } });
    } else if (body === null) {
      entry.status = 400;
      sendJson(response, 400, BUILDERS[api].error("the request body is not JSON"));
    } else {
      entry.status = answer(api, body, response);
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  return {
    port,
    url: `http://127.0.0.1:${port}`,
    requests: recorder.requests,
    requestsContaining: recorder.containing,
    get agentTurns() {
      return agentTurns;
    },
    close: () => new Promise((resolve) => {
      if (!server.listening) return resolve();
      server.close(() => resolve());
      server.closeAllConnections();
    }),
  };
}
