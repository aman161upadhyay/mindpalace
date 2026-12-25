// Captures API test against the local test rig (in-memory Postgres).
// Start the rig first with every migration applied, e.g.:
//   npm run build
//   node scripts/local-test/build.cjs
//   LT_PHASE=all PORT=3100 DIST_DIR=$PWD/dist MIGRATIONS_DIR=$PWD/drizzle \
//     JWT_SECRET=test-secret DATABASE_URL=postgres://u:p@localhost/db \
//     node scripts/local-test/server.mjs
// Then: node scripts/local-test/captures-test.mjs
import { spawn } from "node:child_process";

const BASE = process.env.CAPTURES_TEST_BASE || "http://localhost:3100";
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => {
  cond ? pass++ : fail++;
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : "  <-- " + extra}`);
};

let cookie = "";
async function api(method, path, { body, bearer, useCookie = false } = {}) {
  const headers = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (bearer) headers.authorization = "Bearer " + bearer;
  if (useCookie && cookie) headers.cookie = cookie;
  const r = await fetch(BASE + path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const setCookie = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
  if (setCookie.length) cookie = setCookie.map((x) => x.split(";")[0]).join("; ");
  let data;
  const text = await r.text();
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: r.status, data };
}

// Register a fresh user (also creates an API token).
const username = "captures_" + Date.now().toString(36);
let r = await api("POST", "/api/auth/register", {
  body: { username, email: username + "@example.com", password: "CapturesPassw0rd!" },
});
ok("register works", r.status === 201, "got " + r.status + " " + JSON.stringify(r.data));
const extensionToken = r.data.apiToken;
ok("register returns an extension API token", typeof extensionToken === "string" && extensionToken.startsWith("hc_"));

// Extension tokens must NOT reach the diary; a captures token is separate.
r = await api("GET", "/api/captures", { bearer: extensionToken });
ok("extension token cannot read captures (403)", r.status === 403, "got " + r.status);
r = await api("POST", "/api/captures", { bearer: extensionToken, body: { text: "extension should not write diary" } });
ok("extension token cannot write captures (403)", r.status === 403, "got " + r.status);
r = await api("POST", "/api/tokens", { useCookie: true, body: { label: "Test captures full", scope: "captures:full" } });
ok("create captures:full token", r.status === 201 && r.data.scope === "captures:full", JSON.stringify(r.data));
const token = r.data.token;
r = await api("POST", "/api/tokens", { useCookie: true, body: { label: "Test captures write", scope: "captures:write" } });
const writeToken = r.data.token;
r = await api("POST", "/api/captures", { bearer: writeToken, body: { text: "add-only token entry", kind: "note" } });
ok("captures:write token can add", r.status === 201, "got " + r.status);
r = await api("GET", "/api/captures", { bearer: writeToken });
ok("captures:write token cannot read (403)", r.status === 403, "got " + r.status);
r = await api("GET", "/api/folders", { bearer: writeToken });
ok("captures:write token can list folders", r.status === 200, "got " + r.status);
r = await api("POST", "/api/extension/save", { body: { apiToken: token, text: "x", sourceUrl: "https://example.com" } });
ok("captures token cannot use extension save (403)", r.status === 403, "got " + r.status);

// Unauthenticated access is refused.
r = await api("GET", "/api/captures");
ok("captures list requires auth (401)", r.status === 401, "got " + r.status);
r = await api("POST", "/api/captures", { body: { text: "nope" }, bearer: "hc_wrong" });
ok("bad token is refused (401)", r.status === 401, "got " + r.status);

// The audio-input flow: dictated diary entry via API token.
r = await api("POST", "/api/captures", {
  bearer: token,
  body: {
    text: "I am doing the glacier navigation trip in Chile today and it looks amazing. It is beautiful. This is my diary entry for today.",
    folderName: "Diary",
    kind: "diary",
    tags: ["Chile", "travel"],
    source: "muse-audio",
  },
});
ok("dictated diary capture saves via token (201)", r.status === 201, "got " + r.status + " " + JSON.stringify(r.data));
ok("capture lands in Diary folder", r.data.folderName === "Diary", JSON.stringify(r.data));
ok("title derived from first sentence", typeof r.data.title === "string" && r.data.title.includes("glacier"), r.data.title);
const diaryId = r.data.id;

// Kind-based default folder + tag creation.
r = await api("POST", "/api/captures", {
  bearer: token,
  body: { text: "Voice-first capture for everything I think.", kind: "idea", tags: ["product"], source: "mcp" },
});
ok("idea capture defaults to Ideas folder", r.status === 201 && r.data.folderName === "Ideas", JSON.stringify(r.data));

r = await api("POST", "/api/captures", {
  bearer: token,
  body: { text: "Torres del Paine's granite towers rise about 2,500 metres above sea level.", kind: "fact", tags: ["Chile"], source: "muse-audio" },
});
ok("fact capture defaults to Facts folder", r.status === 201 && r.data.folderName === "Facts", JSON.stringify(r.data));

r = await api("POST", "/api/captures", {
  bearer: token,
  body: { text: "“The mountains are calling and I must go.” — John Muir", kind: "quote", source: "muse-audio" },
});
ok("quote capture defaults to Good Quotes folder", r.status === 201 && r.data.folderName === "Good Quotes", JSON.stringify(r.data));

// Starter folders exist with counts.
r = await api("GET", "/api/folders", { bearer: token });
const folderNames = (r.data || []).map((f) => f.name);
ok("starter folders exist (Diary/Ideas/Insights/Power/People/Facts/Good Quotes)",
  ["Diary", "Ideas", "Insights", "Power", "People", "Facts", "Good Quotes"].every((n) => folderNames.includes(n)), folderNames.join(","));
const diaryFolder = r.data.find((f) => f.name === "Diary");
ok("Diary folder count is 1", diaryFolder.captureCount === 1, JSON.stringify(diaryFolder));

// Search + filters.
r = await api("GET", "/api/captures?q=glacier", { bearer: token });
ok("search finds the glacier entry", r.status === 200 && r.data.length === 1 && r.data[0].id === diaryId, JSON.stringify(r.data).slice(0, 200));
r = await api("GET", `/api/captures?folderId=${diaryFolder.id}`, { useCookie: true });
ok("folder filter works with cookie auth", r.status === 200 && r.data.length === 1, JSON.stringify(r.data).slice(0, 200));

// Custom folder creation is idempotent by name.
r = await api("POST", "/api/folders", { bearer: token, body: { name: "Power" } });
ok("creating an existing folder returns it (200)", r.status === 200 && r.data.name === "Power", "got " + r.status);
r = await api("POST", "/api/folders", { bearer: token, body: { name: "HBS" } });
ok("new folder creates (201)", r.status === 201 && r.data.name === "HBS", "got " + r.status);

// Edit, soft-delete, restore, purge.
r = await api("PATCH", `/api/captures/${diaryId}`, { useCookie: true, body: { title: "Glacier navigation day", tags: ["Chile", "Patagonia"] } });
ok("edit capture title/tags", r.status === 200 && r.data.title === "Glacier navigation day", JSON.stringify(r.data).slice(0, 200));
r = await api("DELETE", `/api/captures/${diaryId}`, { useCookie: true });
ok("soft delete works", r.status === 200, "got " + r.status);
r = await api("GET", "/api/captures?q=glacier", { bearer: token });
ok("trashed capture leaves search results", r.data.length === 0, JSON.stringify(r.data).slice(0, 120));
r = await api("GET", "/api/captures?action=trash", { useCookie: true });
ok("trash lists the capture", r.data.some((c) => c.id === diaryId), JSON.stringify(r.data).slice(0, 120));
r = await api("PATCH", `/api/captures/${diaryId}?action=restore`, { useCookie: true });
ok("restore works", r.status === 200, "got " + r.status);

// AI Brain Pack: captures included, Diary excluded unless opted in.
r = await api("GET", "/api/highlights?action=export&format=ai-pack", { useCookie: true });
let packNames = (r.data.files || []).map((f) => f.filename);
ok("AI Brain Pack includes captures but excludes Diary by default",
  packNames.includes("captures/Ideas.md") && packNames.includes("captures.jsonl") && !packNames.includes("captures/Diary.md"),
  packNames.join(","));
r = await api("GET", "/api/highlights?action=export&format=ai-pack&includeDiary=1", { useCookie: true });
packNames = (r.data.files || []).map((f) => f.filename);
ok("AI Brain Pack includes Diary with includeDiary=1",
  packNames.includes("captures/Diary.md"), packNames.join(","));
r = await api("GET", "/api/highlights?action=export&format=ai-pack&includeCaptures=0", { useCookie: true });
packNames = (r.data.files || []).map((f) => f.filename);
ok("AI Brain Pack excludes all captures with includeCaptures=0",
  !packNames.some((n) => n.startsWith("captures")), packNames.join(","));

// Cross-user isolation: a second user sees none of this.
const savedCookie = cookie;
cookie = "";
const other = "captures_other_" + Date.now().toString(36);
r = await api("POST", "/api/auth/register", {
  body: { username: other, email: other + "@example.com", password: "CapturesPassw0rd!" },
});
r = await api("POST", "/api/tokens", { useCookie: true, body: { label: "Other captures", scope: "captures:full" } });
const otherToken = r.data.token;
r = await api("GET", "/api/captures?q=glacier", { bearer: otherToken });
ok("other user cannot see captures", r.status === 200 && r.data.length === 0, JSON.stringify(r.data).slice(0, 120));
r = await api("GET", `/api/captures/${diaryId}`, { bearer: otherToken });
ok("other user cannot read capture by id (404)", r.status === 404, "got " + r.status);

// Adversarial regressions (Council of LLMs, 2026-12-18).
cookie = savedCookie;
r = await api("POST", "/api/captures", { bearer: token, body: { text: "wildcard folder probe", folderName: "%" } });
ok("folderName '%' creates a literal % folder, not a wildcard match",
  r.status === 201 && r.data.folderName === "%", JSON.stringify(r.data).slice(0, 160));
r = await api("GET", "/api/captures?limit=1.5", { bearer: token });
ok("fractional limit does not 500", r.status === 200, "got " + r.status);
r = await api("POST", "/api/captures", {
  bearer: token,
  body: { text: "too many tags", tags: Array.from({ length: 51 }, (_, i) => "t" + i) },
});
ok("51 tags rejected with 400, not 500", r.status === 400, "got " + r.status);
r = await api("GET", "/api/folders", { bearer: token });
const ideasFolder = r.data.find((f) => f.name === "Ideas");
r = await api("PATCH", `/api/folders/${ideasFolder.id}`, { bearer: token, body: { name: "Diary" } });
ok("rename folder to existing name rejected (409)", r.status === 409, "got " + r.status);
r = await api("PATCH", `/api/folders/${ideasFolder.id}`, { bearer: token, body: { sortOrder: 9999999999 } });
ok("sortOrder overflow rejected with 400, not 500", r.status === 400, "got " + r.status);
r = await api("GET", "/api/captures?action=meta", { bearer: token });
ok("meta returns total + tag counts", r.status === 200 && r.data.total >= 4 && typeof r.data.tagCounts === "object",
  JSON.stringify(r.data).slice(0, 160));
const thisMonth = new Date().toISOString().slice(0, 7);
r = await api("GET", `/api/captures?action=calendar&month=${thisMonth}`, { bearer: token });
ok("calendar returns per-day counts", r.status === 200 && Object.values(r.data.days).reduce((a, b) => a + b, 0) >= 4,
  JSON.stringify(r.data).slice(0, 160));

// MCP server round-trip against the same local API.
const mcp = spawn("node", [new URL("../../mcp/mind-palace-captures.mjs", import.meta.url).pathname], {
  env: { ...process.env, MIND_PALACE_API_TOKEN: token, MIND_PALACE_BASE_URL: BASE },
  stdio: ["pipe", "pipe", "inherit"],
});
const mcpLines = [];
let mcpBuffer = "";
mcp.stdout.on("data", (chunk) => {
  mcpBuffer += chunk.toString();
  let idx;
  while ((idx = mcpBuffer.indexOf("\n")) >= 0) {
    const line = mcpBuffer.slice(0, idx).trim();
    mcpBuffer = mcpBuffer.slice(idx + 1);
    if (line) mcpLines.push(JSON.parse(line));
  }
});
const sendMcp = (obj) => mcp.stdin.write(JSON.stringify(obj) + "\n");
sendMcp({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2024-11-05" } });
sendMcp({ jsonrpc: "2.0", method: "notifications/initialized" });
sendMcp({ jsonrpc: "2.0", id: 2, method: "tools/list" });
sendMcp({
  jsonrpc: "2.0", id: 3, method: "tools/call",
  params: {
    name: "add_to_mind_palace",
    arguments: { text: "Insight: people remember how you made them feel.", folder: "People", kind: "insight", tags: ["people"], source: "muse-audio" },
  },
});
sendMcp({
  jsonrpc: "2.0", id: 4, method: "tools/call",
  params: { name: "search_mind_palace_captures", arguments: { query: "glacier" } },
});
await new Promise((resolve) => setTimeout(resolve, 3000));
mcp.kill();
const byId = Object.fromEntries(mcpLines.map((m) => [m.id, m]));
ok("MCP initialize responds", !!byId[1]?.result?.serverInfo, JSON.stringify(mcpLines).slice(0, 200));
ok("MCP tools/list has add_to_mind_palace",
  (byId[2]?.result?.tools || []).some((t) => t.name === "add_to_mind_palace"), JSON.stringify(byId[2]).slice(0, 200));
ok("MCP add_to_mind_palace saves into People folder",
  (byId[3]?.result?.content?.[0]?.text || "").includes("People"), JSON.stringify(byId[3]).slice(0, 300));
ok("MCP search finds glacier entry",
  (byId[4]?.result?.content?.[0]?.text || "").toLowerCase().includes("glacier"), JSON.stringify(byId[4]).slice(0, 300));

console.log(`\nSUMMARY: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
