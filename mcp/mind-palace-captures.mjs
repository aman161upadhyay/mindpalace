#!/usr/bin/env node
// Mind Palace Captures — a dependency-free MCP server (stdio, JSON-RPC).
//
// Lets an assistant save dictated/typed entries into Mind Palace Captures:
// diary entries, ideas, insights, notes about power or people — organised
// in folders with tags, separate from web highlights.
//
// Setup: create an Audio recordings token (captures:write for add-only, or
// captures:full to also search) in Mind Palace → Settings → API tokens, then
// run this server with it in the environment (never commit the token):
//
//   MIND_PALACE_API_TOKEN=hc_… node mcp/mind-palace-captures.mjs
//
// Optional: MIND_PALACE_BASE_URL (default https://themindpalace.org).
// See mcp/README.md for client configuration examples.

import { createInterface } from "node:readline";

function resolveBaseUrl() {
  const raw = (process.env.MIND_PALACE_BASE_URL || "https://themindpalace.org").replace(/\/+$/, "");
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`MIND_PALACE_BASE_URL is not a valid URL: ${raw}`);
  }
  const isLocal = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  if (url.protocol !== "https:" && !isLocal) {
    // The API token travels in the Authorization header; never send it in clear.
    throw new Error("MIND_PALACE_BASE_URL must use https (http is allowed only for localhost).");
  }
  return raw;
}
const BASE_URL = resolveBaseUrl();
const API_TOKEN = process.env.MIND_PALACE_API_TOKEN || "";

const TOOLS = [
  {
    name: "add_to_mind_palace",
    description:
      "Save a dictated or typed entry to the user's Mind Palace Captures, in a folder with tags. " +
      "Use when the user says things like 'add this to Mind Palace', 'save this as a diary entry', " +
      "or asks to remember an idea/insight. Text only; no audio is stored.",
    inputSchema: {
      type: "object",
      properties: {
        text: { type: "string", description: "The entry text, exactly as the user dictated/wrote it." },
        title: { type: "string", description: "Optional short title. Derived from the first line if omitted." },
        folder: {
          type: "string",
          description: "Folder name, e.g. Diary, Ideas, Insights, Power, People, Facts, Good Quotes. Created if it does not exist. Defaults from kind, else Inbox.",
        },
        kind: {
          type: "string",
          enum: ["diary", "idea", "insight", "fact", "quote", "note", "task", "person", "thought"],
          description: "What sort of entry this is.",
        },
        tags: {
          type: "array",
          items: { type: "string" },
          description: "Tag names, e.g. [\"Chile\", \"travel\"]. Created if they do not exist.",
        },
        source: {
          type: "string",
          enum: ["muse-audio", "muse-text", "mcp", "claude", "codex", "api"],
          description: "Where the capture came from. Defaults to mcp.",
        },
      },
      required: ["text"],
    },
  },
  {
    name: "list_mind_palace_folders",
    description: "List the user's Mind Palace capture folders with how many captures each holds.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "search_mind_palace_captures",
    description: "Search the user's Mind Palace captures by text, optionally within one folder.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Text to search for in capture titles and bodies." },
        folder: { type: "string", description: "Optional folder name to limit the search to." },
        limit: { type: "number", description: "Maximum results (default 20, max 100)." },
      },
    },
  },
];

async function api(path, init = {}) {
  if (!API_TOKEN) {
    throw new Error(
      "MIND_PALACE_API_TOKEN is not set. Create a token in Mind Palace → Settings → API tokens and pass it in the MCP server environment."
    );
  }
  const res = await fetch(`${BASE_URL}${path}`, {
    ...init,
    signal: AbortSignal.timeout(30_000),
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${API_TOKEN}`,
      ...(init.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Mind Palace API error (${res.status})`);
  return data;
}

async function callTool(name, args = {}) {
  if (name === "add_to_mind_palace") {
    if (!args.text || typeof args.text !== "string") throw new Error("text is required");
    const capture = await api("/api/captures", {
      method: "POST",
      body: JSON.stringify({
        text: args.text,
        title: args.title,
        folderName: args.folder,
        kind: args.kind,
        tags: args.tags,
        source: args.source || "mcp",
      }),
    });
    return (
      `Saved to Mind Palace Captures: “${capture.title}” in folder ${capture.folderName || "Unfiled"}` +
      ` (id ${capture.id}, ${capture.kind}, ${capture.source}). View it at ${BASE_URL}/audio`
    );
  }

  if (name === "list_mind_palace_folders") {
    const folders = await api("/api/folders");
    if (!folders.length) return "No capture folders yet.";
    return folders.map((f) => `- ${f.name}: ${f.captureCount ?? 0} captures`).join("\n");
  }

  if (name === "search_mind_palace_captures") {
    const params = new URLSearchParams();
    if (args.query) params.set("q", String(args.query));
    params.set("limit", String(Math.min(Math.max(Math.floor(Number(args.limit)) || 20, 1), 100)));
    if (args.folder) {
      // Resolve the folder server-side: filtering after a newest-N fetch
      // would miss older entries in that folder entirely.
      const folders = await api("/api/folders");
      const wanted = String(args.folder).trim().toLowerCase();
      const folder = folders.find((f) => f.name.toLowerCase() === wanted);
      if (!folder) return `No folder named “${args.folder}”. Folders: ${folders.map((f) => f.name).join(", ")}`;
      params.set("folderId", String(folder.id));
    }
    const captures = await api(`/api/captures?${params.toString()}`);
    if (!captures.length) return "No captures matched.";
    return captures
      .map((c) => {
        const date = c.createdAt ? new Date(c.createdAt).toISOString().slice(0, 10) : "";
        const preview = c.body.length > 300 ? c.body.slice(0, 300) + "…" : c.body;
        return `## ${c.title || "Untitled capture"} (${c.folderName || "Unfiled"}, ${date})\n${preview}`;
      })
      .join("\n\n");
  }

  throw new Error(`Unknown tool: ${name}`);
}

const SUPPORTED_PROTOCOL_VERSIONS = ["2024-11-05", "2025-03-26", "2025-06-18"];

function send(message) {
  process.stdout.write(JSON.stringify(message) + "\n");
}

const rl = createInterface({ input: process.stdin });

rl.on("line", async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let message;
  try {
    message = JSON.parse(trimmed);
  } catch {
    send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
    return;
  }
  if (Array.isArray(message) || !message || typeof message !== "object") {
    send({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request: batching is not supported" } });
    return;
  }

  const { id, method, params } = message;
  const isNotification = id === undefined || id === null;

  try {
    if (method === "initialize") {
      send({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: SUPPORTED_PROTOCOL_VERSIONS.includes(params?.protocolVersion)
            ? params.protocolVersion
            : "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "mind-palace-captures", version: "1.0.0" },
        },
      });
    } else if (method === "ping") {
      if (!isNotification) send({ jsonrpc: "2.0", id, result: {} });
    } else if (method === "tools/list") {
      send({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
    } else if (method === "tools/call") {
      const text = await callTool(params?.name, params?.arguments || {});
      send({
        jsonrpc: "2.0",
        id,
        result: { content: [{ type: "text", text }], isError: false },
      });
    } else if (!isNotification) {
      send({
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Method not found: ${method}` },
      });
    }
    // Notifications (e.g. notifications/initialized) need no reply.
  } catch (err) {
    const text = err instanceof Error ? err.message : String(err);
    if (method === "tools/call" && !isNotification) {
      send({
        jsonrpc: "2.0",
        id,
        result: { content: [{ type: "text", text }], isError: true },
      });
    } else if (!isNotification) {
      send({ jsonrpc: "2.0", id, error: { code: -32603, message: text } });
    }
  }
});
