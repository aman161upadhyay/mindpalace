# Mind Palace Captures — MCP server

Save dictated or typed entries (diary, ideas, insights, notes on power or
people) into **Mind Palace Captures** from an AI assistant, organised in
folders with tags, separate from your web highlights.

> “Add this to Mind Palace, Diary, tag Chile: today I did the glacier
> navigation trip in Chile and it looks amazing…”

Text only — no audio is stored. The assistant's own speech-to-text produces
the text; this server saves it via `POST /api/captures`.

## Tools

| Tool | What it does |
|---|---|
| `add_to_mind_palace` | Save an entry: `text` (required), `title?`, `folder?`, `kind?` (diary/idea/insight/fact/quote/note/task/person/thought), `tags?`, `source?`. Folders and tags are created if missing. |
| `list_mind_palace_folders` | List capture folders with counts. |
| `search_mind_palace_captures` | Search captures by text, optionally within a folder. |

## Setup

1. In Mind Palace, go to **Settings → API tokens** and create an
   **Audio recordings** token: *add only* (`captures:write`) if the
   assistant should only save entries, or *full access* (`captures:full`)
   if it should also search/read them. Chrome extension tokens cannot
   access recordings at all. The token looks like `hc_…`.
2. Give it to the server through the environment — **never commit it**:

   ```bash
   MIND_PALACE_API_TOKEN=hc_… node mcp/mind-palace-captures.mjs
   ```

   Optional: `MIND_PALACE_BASE_URL` (default `https://themindpalace.org`; must be https except localhost, since the token travels in the Authorization header).

No dependencies: any Node 18+ runs it (uses global `fetch`).

## Client configuration

### Claude Code

```bash
claude mcp add mind-palace \
  --env MIND_PALACE_API_TOKEN=hc_… \
  -- node /path/to/mindpalace/mcp/mind-palace-captures.mjs
```

### Generic MCP client (JSON config)

```json
{
  "mcpServers": {
    "mind-palace": {
      "command": "node",
      "args": ["/path/to/mindpalace/mcp/mind-palace-captures.mjs"],
      "env": { "MIND_PALACE_API_TOKEN": "hc_…" }
    }
  }
}
```

### Muse (Hazel)

Muse can call the same API directly — no local MCP process needed. Keep the
token in Muse's secure storage (not in chat), and ask Hazel to save with
`source: "muse-audio"` when you dictated the entry, `muse-text` when typed.

## API underneath

The MCP server is a thin wrapper over the captures API, which any client or
hook can call directly:

```bash
curl -X POST https://themindpalace.org/api/captures \
  -H "Authorization: Bearer hc_…" \
  -H "Content-Type: application/json" \
  -d '{
    "text": "Today I did the glacier navigation trip in Chile and it looks amazing.",
    "folderName": "Diary",
    "kind": "diary",
    "tags": ["Chile", "travel"],
    "source": "muse-audio"
  }'
```

`GET /api/folders` lists folders; `GET /api/captures?q=glacier` searches.
See `CONTEXT.md` §4 (Captures) for the full API.
