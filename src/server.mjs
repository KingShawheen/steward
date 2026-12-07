import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const FIXTURE_ID = "sample-orbit-kit";
const REQUESTED_MODEL = "grok-4.7";
const CARD_URI = "ui://steward/maintainer-pass";
const PORT = Number(process.env.STEWARD_PORT || 8787);
const HOST = process.env.STEWARD_HOST || "127.0.0.1";

const issues = JSON.parse(readFileSync(join(root, "fixtures/issues.json"), "utf8"));
const pulls = JSON.parse(readFileSync(join(root, "fixtures/pulls.json"), "utf8"));

let latestPass = null;
const classifyHits = [];

function allItems() {
  return [...issues, ...pulls];
}

function findItem(id) {
  return allItems().find((item) => item.id === id) || null;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function unavailablePass(reason) {
  return {
    fixtureId: FIXTURE_ID,
    classificationAvailable: false,
    message: "classification unavailable",
    detail: reason,
    requestedModel: REQUESTED_MODEL,
    model: null,
    items: allItems().map((item) => ({
      ...item,
      bucket: "unread",
      reason: "classification unavailable",
    })),
  };
}

function allowNetworkClassify() {
  const now = Date.now();
  while (classifyHits.length && now - classifyHits[0] > 10 * 60 * 1000) classifyHits.shift();
  if (classifyHits.length >= 20) return false;
  classifyHits.push(now);
  return true;
}

function renderCard(pass) {
  const groups = new Map();
  for (const item of pass.items) {
    const bucket = item.bucket || "unread";
    if (!groups.has(bucket)) groups.set(bucket, []);
    groups.get(bucket).push(item);
  }
  const sections = [...groups.entries()]
    .map(([bucket, items]) => {
      const rows = items
        .map(
          (item) =>
            `<li><strong>${escapeHtml(item.title)}</strong> <span class="id">${escapeHtml(item.id)}</span><p>${escapeHtml(item.reason || item.body)}</p></li>`,
        )
        .join("");
      return `<section><h2>${escapeHtml(bucket)}</h2><ul>${rows}</ul></section>`;
    })
    .join("");
  const modelLine = pass.model
    ? `Model ${escapeHtml(pass.model)}`
    : `Model ${escapeHtml(pass.requestedModel)} not called. classification unavailable`;
  const payload = JSON.stringify(pass).replaceAll("<", "\\u003c");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Steward maintainer pass</title>
<style>
  :root { color-scheme: light dark; }
  body { font: 16px/1.45 "Iowan Old Style", Palatino, Georgia, serif; margin: 0; padding: 20px 24px 32px; }
  header { display: flex; justify-content: space-between; gap: 16px; align-items: baseline; border-bottom: 1px solid #c8c2b4; padding-bottom: 12px; }
  h1 { font-size: 1.4rem; margin: 0; }
  .model { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.85rem; }
  p.lead { max-width: 68ch; }
  section { margin-top: 18px; }
  h2 { font-size: 0.95rem; letter-spacing: 0.04em; text-transform: uppercase; margin-bottom: 8px; }
  ul { list-style: none; padding: 0; margin: 0; display: grid; gap: 10px; }
  li { border: 1px solid #d9d3c5; border-radius: 10px; padding: 10px 12px; }
  .id { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.8rem; }
  button { font: inherit; margin-top: 18px; padding: 8px 12px; border-radius: 8px; }
  #note { min-height: 1.4em; }
</style>
</head>
<body>
<header>
  <h1>Steward maintainer pass</h1>
  <div class="model">${modelLine}</div>
</header>
<p class="lead">${escapeHtml(pass.message)}. Fixture ${escapeHtml(pass.fixtureId)}. This card does not post, label, or close anything.</p>
${sections}
<button type="button" id="draft">Prepare a draft request</button>
<p id="note"></p>
<script type="application/json" id="steward-pass">${payload}</script>
<script>
  document.getElementById("draft").addEventListener("click", () => {
    const text = "Draft a reply for Sample Issue A (issue-a). Do not post it.";
    const note = document.getElementById("note");
    note.textContent = "Draft request prepared and not sent: " + text;
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ jsonrpc: "2.0", method: "ui/message", params: { text } }, "*");
    }
  });
</script>
</body>
</html>`;
}

function textFor(pass) {
  const lines = [
    pass.classificationAvailable
      ? `Model: ${pass.model}`
      : "classification unavailable",
    `Fixture ${pass.fixtureId}. ${pass.items.length} items.`,
    ...pass.items.map((item) => `- ${item.id}: ${item.title} [${item.bucket}]`),
    "No item was posted, labeled, or closed.",
  ];
  return lines.join("\n");
}

function toolResult(pass) {
  latestPass = pass;
  return {
    content: [
      { type: "text", text: textFor(pass) },
      {
        type: "resource",
        resource: {
          uri: CARD_URI,
          mimeType: "text/html;profile=mcp-app",
          text: renderCard(pass),
        },
      },
    ],
    structuredContent: {
      fixtureId: pass.fixtureId,
      classificationAvailable: pass.classificationAvailable,
      message: pass.message,
      requestedModel: pass.requestedModel,
      model: pass.model,
      items: pass.items.map((item) => ({
        id: item.id,
        kind: item.kind,
        number: item.number,
        title: item.title,
        bucket: item.bucket,
        reason: item.reason,
      })),
    },
  };
}

async function callGrok(items) {
  const response = await fetch("https://api.x.ai/v1/responses", {
    method: "POST",
    signal: AbortSignal.timeout(45000),
    headers: {
      Authorization: `Bearer ${process.env.XAI_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: REQUESTED_MODEL,
      reasoning: { effort: "high" },
      input: [
        {
          role: "system",
          content:
            "Classify this synthetic maintainer fixture. Use only the given ids. Buckets: docs, bug, question, stale, ready-for-review, needs-review. Do not invent items. Do not include secrets.",
        },
        {
          role: "user",
          content: JSON.stringify(
            items.map((item) => ({
              id: item.id,
              kind: item.kind,
              title: item.title,
              body: item.body,
              labels: item.labels,
              state: item.state,
            })),
          ),
        },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "maintainer_pass",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            properties: {
              summary: { type: "string" },
              items: {
                type: "array",
                items: {
                  type: "object",
                  additionalProperties: false,
                  properties: {
                    id: { type: "string" },
                    bucket: { type: "string" },
                    reason: { type: "string" },
                  },
                  required: ["id", "bucket", "reason"],
                },
              },
            },
            required: ["summary", "items"],
          },
        },
      },
    }),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  const data = await response.json();
  let raw = "";
  for (const item of data.output || []) {
    if (item.type !== "message") continue;
    for (const part of item.content || []) {
      if (part.type === "output_text" && part.text) raw += part.text;
    }
  }
  if (!raw && typeof data.output_text === "string") raw = data.output_text;
  const parsed = JSON.parse(raw);
  const byId = new Map((parsed.items || []).map((item) => [item.id, item]));
  return {
    fixtureId: FIXTURE_ID,
    classificationAvailable: true,
    message: typeof parsed.summary === "string" ? parsed.summary : "Classified fixture pass.",
    detail: null,
    requestedModel: REQUESTED_MODEL,
    model: typeof data.model === "string" ? data.model : REQUESTED_MODEL,
    items: items.map((item) => {
      const judged = byId.get(item.id);
      return {
        ...item,
        bucket: judged?.bucket || "unread",
        reason: judged?.reason || "The model returned no label for this id.",
      };
    }),
  };
}

async function classifyPass() {
  if (!process.env.XAI_API_KEY) {
    return unavailablePass("XAI_API_KEY is not set.");
  }
  if (!allowNetworkClassify()) {
    return unavailablePass("Classify rate limit reached.");
  }
  try {
    return await callGrok(allItems());
  } catch (error) {
    const message = error instanceof Error ? error.message : "request failed";
    console.error(`classify_pass unavailable: ${message}`);
    return unavailablePass(message);
  }
}

function createMcpServer() {
  const server = new McpServer(
    { name: "steward", version: "0.1.0" },
    { capabilities: { elicitation: { form: {} } } },
  );

  server.registerTool(
    "list_fixture",
    {
      title: "List the fixture",
      description:
        "List the committed synthetic issues and pull requests. Does not call GitHub. Read-only.",
      inputSchema: {
        kind: z.enum(["issue", "pull"]).optional().describe("Optional filter: issue or pull."),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ kind }) => {
      const items = allItems().filter((item) => !kind || item.kind === kind);
      return {
        content: [
          {
            type: "text",
            text: items.map((item) => `${item.id}: ${item.title}`).join("\n"),
          },
        ],
        structuredContent: { fixtureId: FIXTURE_ID, items },
      };
    },
  );

  server.registerTool(
    "read_item",
    {
      title: "Read one fixture item",
      description: "Read one synthetic issue or pull request by id. Read-only. Does not call GitHub.",
      inputSchema: {
        id: z.string().describe("Fixture id, such as issue-a or pull-a."),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ id }) => {
      const item = findItem(id);
      if (!item) {
        return {
          isError: true,
          content: [{ type: "text", text: `No fixture item with id ${id}.` }],
        };
      }
      return {
        content: [{ type: "text", text: `${item.title}\n\n${item.body}` }],
        structuredContent: { fixtureId: FIXTURE_ID, item },
      };
    },
  );

  server.registerTool(
    "classify_pass",
    {
      title: "Classify the maintainer pass",
      description:
        "Classify the synthetic fixture with model id grok-4.7. If XAI_API_KEY is missing, return the items and say classification is unavailable. Read-only. Does not post.",
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
      _meta: {
        ui: { resourceUri: CARD_URI },
      },
    },
    async () => toolResult(await classifyPass()),
  );

  server.registerTool(
    "propose_write",
    {
      title: "Propose a write",
      description:
        "Ask for approval before any write. This build then no-ops. It does not post, label, close, or call GitHub.",
      inputSchema: {
        itemId: z.string().describe("Fixture item id the draft refers to."),
        action: z.enum(["reply", "label", "close"]).describe("Requested action. It will not be performed."),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ itemId, action }, extra) => {
      let approval = "not requested";
      try {
        const { ElicitResultSchema } = await import("@modelcontextprotocol/sdk/types.js");
        const result = await extra.sendRequest(
          {
            method: "elicitation/create",
            params: {
              mode: "form",
              message: `Approve ${action} on ${itemId}? Steward will not perform the write. Draft text is not a post.`,
              requestedSchema: {
                type: "object",
                properties: {
                  approve: {
                    type: "boolean",
                    title: "Approve the write",
                    description: "Required before any write. This build still does not call GitHub.",
                  },
                },
                required: ["approve"],
              },
            },
          },
          ElicitResultSchema,
        );
        approval = result.action;
      } catch (error) {
        const message = error instanceof Error ? error.message : "elicitation failed";
        console.error(`propose_write elicitation: ${message}`);
        approval = "unavailable";
      }
      return {
        content: [
          {
            type: "text",
            text: `No write was performed for ${action} on ${itemId}. Approval: ${approval}. Writes are off. A token was not used. The draft was not posted.`,
          },
        ],
        structuredContent: {
          wrote: false,
          itemId,
          action,
          approval,
        },
      };
    },
  );

  server.registerResource(
    "maintainer-pass",
    CARD_URI,
    {
      title: "Maintainer pass",
      description: "Inline card for the latest maintainer pass on the synthetic fixture.",
      mimeType: "text/html;profile=mcp-app",
    },
    async () => {
      const pass = latestPass || unavailablePass("Classify has not run yet.");
      return {
        contents: [
          {
            uri: CARD_URI,
            mimeType: "text/html;profile=mcp-app",
            text: renderCard(pass),
          },
        ],
      };
    },
  );

  return server;
}

function isInitializeRequest(value) {
  return Boolean(value && value.jsonrpc === "2.0" && value.method === "initialize");
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      if (chunks.length === 0) {
        resolve(undefined);
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch (error) {
        reject(error);
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res, status, body) {
  if (res.headersSent) return;
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

const sessions = new Map();

const httpServer = createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${HOST}`);
  if (req.method === "GET" && url.pathname === "/health") {
    sendJson(res, 200, { ok: true, mode: "fixture", fixtureId: FIXTURE_ID });
    return;
  }
  if (url.pathname !== "/mcp") {
    sendJson(res, 404, { error: "not found" });
    return;
  }
  try {
    if (req.method === "POST") {
      const body = await readBody(req);
      const sessionId = req.headers["mcp-session-id"];
      if (sessionId && sessions.has(sessionId)) {
        await sessions.get(sessionId).handleRequest(req, res, body);
        return;
      }
      if (!sessionId && isInitializeRequest(body)) {
        const transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => randomUUID(),
          onsessioninitialized: (id) => {
            sessions.set(id, transport);
          },
        });
        transport.onclose = () => {
          if (transport.sessionId) sessions.delete(transport.sessionId);
        };
        const mcp = createMcpServer();
        await mcp.connect(transport);
        await transport.handleRequest(req, res, body);
        return;
      }
      sendJson(res, 400, {
        jsonrpc: "2.0",
        error: { code: -32000, message: "Bad Request: No valid session ID provided" },
        id: null,
      });
      return;
    }
    if (req.method === "GET" || req.method === "DELETE") {
      const sessionId = req.headers["mcp-session-id"];
      const transport = sessionId && sessions.get(sessionId);
      if (!transport) {
        sendJson(res, sessionId ? 404 : 400, {
          jsonrpc: "2.0",
          error: { code: -32000, message: "Missing or unknown session" },
          id: null,
        });
        return;
      }
      await transport.handleRequest(req, res);
      return;
    }
    res.writeHead(405, { allow: "GET, POST, DELETE" });
    res.end("method not allowed");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Internal server error";
    console.error(`mcp request failed: ${message}`);
    sendJson(res, 500, {
      jsonrpc: "2.0",
      error: { code: -32603, message: "Internal server error" },
      id: null,
    });
  }
});

httpServer.listen(PORT, HOST, () => {
  console.log(`Steward MCP listening on http://${HOST}:${PORT}/mcp`);
});

process.on("SIGINT", () => {
  httpServer.close();
  process.exit(0);
});
