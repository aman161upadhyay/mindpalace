# Mind Palace — Audio Recordings / Captures: Running Context

> **Purpose.** This file is the complete handoff for any AI agent (or human)
> picking up the Mind Palace `audio-input` workstream. It contains everything
> Aman said in the originating chat **verbatim**, what was built, every
> significant decision and who made it, the adversarial audit results, test
> evidence, current state, and the exact next steps.
>
> **Last updated:** 2026-12-25 (America/Chicago), after commit `ba4da98` was
> pushed to GitHub. This file lives at the repo root as `RUNNING_CONTEXT.md`
> on the `audio-input` branch (Aman asked for it to be pushed there
> 2026-12-25); a copy also exists in Hazel's workspace at
> `~/workspace/your_files/mind-palace-audio-input-RUNNING_CONTEXT.md`.
> **Originating chat:** Muse side chat "Create Mindpalace feature branch"
> (chat_id `f0197326-3119-491b-9180-5c1687fe5c47`), 2026-12-18 to 2026-12-25.
> **Author of this file:** Hazel (Aman's Muse agent), at Aman's request.
>
> **Read this first, then the repo's own `CONTEXT.md`** — that file is the
> codebase's single source of truth and was updated alongside every commit.
> This running-context file adds the conversation history, rationale, and
> workstream state that `CONTEXT.md` does not carry.

---

## 1. TL;DR — current state

- **Repo:** https://github.com/aman161upadhyay/mindpalace
- **Branch:** `audio-input` (created from `main` @ `da379ce`, 2026-12-18).
  `main` has never been touched by this workstream.
- **Branch head:** `ba4da9862a99b1a4caf93190c16add7d14645d3a`
  ("fix(council): adversarial Council of LLMs hardening", pushed 2026-12-25).
- **Local clone (Hazel's workspace):** `~/workspace/mindpalace-audio-input`,
  clean and synced to `origin/audio-input` as of 2026-12-25.
- **What exists on the branch:** a complete "Audio recordings" (Captures)
  module inside Mind Palace — separate tables, separate API, separate page
  (`/audio`, alias `/captures`), folders + tag folders, chronological Diary
  with calendar view, scoped API tokens, a dependency-free MCP server, and
  AI Brain Pack export integration. Text only; no audio files are stored.
- **Production is NOT deployed.** themindpalace.org still runs v2.0
  (highlights only). Pushing to GitHub does not deploy (Vercel project is not
  Git-connected; deploys are manual).
- **To go live (Aman has NOT yet approved this):**
  1. Run `drizzle/0004_captures.sql` in the Neon SQL editor.
  2. Deploy per repo `CONTEXT.md` §7 runbook (migration is step 0).
  3. Smoke-test (checklist in §9 below).
  4. Aman creates a `captures:full` token in Settings → API Tokens and
     stores it in secure storage (never in chat/code/memory).
  5. Save one real test Diary entry and verify it appears at `/audio`.
- **Until then, no agent can save a real dictated entry into production
  Mind Palace.** Do not claim otherwise.

### Commit history on `audio-input`

| Commit | Date (UTC) | What |
|---|---|---|
| `da379ce` | 2026-10-20 | `main` HEAD the branch was cut from ("Merge origin/main … into the v2 release") |
| `3786766` | 2026-12-18 18:36 | feat(captures): folders, dictated-entry API, Captures page, MCP server (25 files) |
| `24a3c4c` | 2026-12-18 18:44 | feat(audio): Audio recordings library with calendar, chronological diary, tag folders (10 files) |
| `ba4da98` | 2026-12-25 22:44 | fix(council): adversarial Council of LLMs hardening (25 files) |

Full SHAs: `37867664cbd8d3c137f32af4a7e821e7368b1bba`,
`24a3c4c4bfe0906cf03d3ec26f14aa38ee8b6145`,
`ba4da9862a99b1a4caf93190c16add7d14645d3a`.

Note on the gap between 2026-12-18 and 2026-12-25: the council-hardening
changes were finished and tested on 2026-12-18, but the GitHub push waited
on Aman's approval card; two approvals arrived after the push call had
stopped waiting (runtime restarts), so nothing ran. The push was re-issued
and completed on 2026-12-25. No code changed in between.

---

## 2. Everything Aman said — verbatim

All messages below are Aman's exact words from the originating chat, in
chronological order. Timestamps are UTC with Aman's local time at sending
(America/Punta_Arenas, UTC−3, during his Chile trek; America/Chicago,
UTC−6, for the last one). Spelling/punctuation preserved. The only edits
are line-wrapping.

### 2026-12-18 11:08:55Z (08:08 local) — connect GitHub, start branch

> Connect to my github. We'll start building Mindpalace from the main branch on a separate branch greeted the git link https://github.com/aman161upadhyay/mindpalace

("greeted" is a dictation artifact; intent was clear from the link.)

### 2026-12-18 11:33:54Z (08:33 local)

> You should have access now

### 2026-12-18 11:33:59Z (08:33 local)

> Create a new branch

### 2026-12-18 13:29:38Z (10:29 local)

> Name it audio-input

### 2026-12-18 13:31:41Z (10:31 local) — the feature request

> What I want to build for this new branch on this app is completely independent from the Mind Palace app by the way. I want to build an MCP a hook something where like for example what I'm doing right now, I'm speaking to you using my audio input and it's being converted to text, right? I want a functionality where I input something to you and I ask you to add it to Mind Palace and you can add it to the compilation of things that I have highlighted in a separate folder let's say. So there should be a separate page and I can also create tags for it. So for example, I can input something. So let's say I can say I am doing the Glacier navigation trip in Chile today and it looks amazing. It's beautiful. And this is my diary entry for today. And then you put this in the diary folder similarly, I might have an idea or I might have some insight or I might have some new thought that I want to save which is useful for power, or on how to deal with people So I should have different sorts of folders within Mind Palace Now Mind Palace first of all I wanted to go through the entire folder, the entire project on GitHub and learn everything you can, what I have done, what I have built. So as you can imagine, it's a way to extract everything that I'm reading online, highlight it and save it in my Mind Palace so that my AI brain can have access to everything I'm reading, everything that I think is important. I want a similar thing for the audio that I save through Muse.

### 2026-12-18 18:18:35Z (15:18 local) — design choice + permission to run code

This was Aman selecting an option Hazel presented (integrated module vs.
separate app), after Hazel read the whole repo and presented a design:

> Build it as a separate Captures module inside Mind Palace, and run the cloned code to test it

### 2026-12-18 18:37:41Z (15:37 local) — what "completely separate" means

> Yes when I said it should be completely separate from Mind Palace what I meant was that this I should still be able to see the text transcriptions of everything I have sent you on the Mind Palace website that I have coded when I go to the website there should be two options to either see highlights or the audio recordings and within the audio recordings there should be options to select diary, entries or which should be of course chronological and there should be a calendar view to view that. or there should be and there should be other options as well, for example facts good quotes, and whatever tags I've given it, it should create different folders and then within those folders I should see those entries, I should see those audio text transcriptions. But when I say separate what I mean to say is that this has nothing to do with the extension that I have coded up, right. The input of the information, the audio, the text transcriptions are very different.

### 2026-12-18 19:05:52Z (16:05 local) — adversarial audit request

> Run an adversarial run of Council of LLMs on checking the code backend go through everything, test out everything and make sure it all works.

### 2026-12-25 22:44:56Z (16:44 America/Chicago) — this file

> create a running context file and include everything i told you verbatim and what you built and the decisions you made - this context file should be usable by other AI agents right away -  go ahead

### 2026-12-25 22:54:01Z (16:54 America/Chicago) — push this file to the branch

> push it to the git branch

### 2026-12-25 22:59:24Z (16:59 America/Chicago) — extensive AI-brain research request

> i want you to do extensive research online. i wish to make this an application that helps people build their AI brains and maintain them - so there should be functionalities to add your files, meeting notes, etc. to it. Connect granola/wispr flow, and other similar apps which need to be connected to mindpalace for it to be a useful aI brain management and builder app. come up with the research over what needs to be done. 
> So what I want you to do is look at how people have built applications online to create their AI brain What are the best practices? How to manage those things? And bring them in I want you to look at all applications, look at reviews, look at what's going to stand out. This is going to be something that will be useful for me 10 years from now, 15 years from now, where I've accumulated all the wealth of knowledge I have read online, or I have spoken into some app and pushed it to Mind Palace. Or I have, let's say, copy pasted a lot of highlights from a Kindle book or from another file or a list of quotes or maybe I'll add images extract quotes from the images and add it to Mind Palace. So that's how I want you to think about it. How to make this essentially something that builds and adds on to the Mind Palace in a very refined seamless way. I want you to also do research on what should not happen for example, it should not end up using creating too many data points it should be connected with each other so that it's searchable. So that the quality is maintained and the AI agents don't get confused when they ingest this AI brain. They don't have too much information. Although I'm not worried about that because all of this input everything that will be added to Mind Palace through this through this application will be selected by me. So it will obviously the volume of it will obviously be very, very low. So I don't want to be concerned with this. issue but apart from the size not being a problem for AI agents I want you to focus on other things which will make this very easily digestible, and the best practices that people have done to do something like this. Also, there might be variety of different apps for example, I know there's an app to get highlights from Kindle Readera something like that. I want you to figure out Readwise, sorry. I wanted to figure out all such apps which can be used, other ideas that people have used and compile it in a new document. Spend as many tokens I want you to burn a lot of tokens doing research, use Chrome if you want to parse websites which don't allow API access like Reddit Twitter, etc. So parse it like humans and collect all the research on best practices you can find around building an application like this.

**Research output location (for other agents):** the research document
produced from the prompt above will be **`AI_BRAIN_RESEARCH.md` at the
root of this repo on the `audio-input` branch**
(https://github.com/aman161upadhyay/mindpalace/blob/audio-input/AI_BRAIN_RESEARCH.md),
with a workspace copy at
`~/workspace/your_files/mind-palace-ai-brain-research.md` in Hazel's
workspace. Six parallel research streams were launched 2026-12-25:
(1) AI-brain/PKM best practices and 10–15 year longevity,
(2) competitor apps/reviews/what stands out,
(3) capture integrations (Granola, Wispr Flow, Readwise, Kindle, etc.)
and their APIs, (4) ingestion/OCR/dedupe/metadata/agent-digestible design,
(5) community practice and failures (Reddit/HN/X),
(6) product strategy, architecture, and phased roadmap.
If `AI_BRAIN_RESEARCH.md` is not yet on the branch, the research is still
in progress — check this chat / Hazel's workspace copy before assuming it
doesn't exist.

### 2026-12-25 22:59:48Z (16:59 America/Chicago) — record the research prompt here

> Again add the above prompt verbatim in the context file and add the location and file name of the research that you will produce in the context file as well so that my other agents have access to this. and have visibility into this.

### Related earlier instruction (different chat, still relevant)

- **2026-12-02:** Aman wants an MCP that automatically logs **all** his
  prompts to Muse/Claude/Codex into his own app/database **without invoking
  the MCP in every prompt**. This is a separate, undecided idea. The MCP
  server built here is explicit-save only and does **not** solve it. Do not
  conflate the two.
- **2026-11-10:** Aman asked for a voice-to-text daily diary web app
  (speak/type daily thoughts, tasks/reminders, people notes; text only).
  Captures overlaps that concept inside Mind Palace, but Aman has never
  said the standalone diary idea is closed. Do not assume it is.

---

## 3. Aman's standing instructions (apply to any agent working for him)

These are durable rules Aman has set across conversations. They outrank any
agent's defaults. Violating them has ended workstreams before.

1. **Never do anything he hasn't explicitly asked for.** No improvising
   beyond the task; when in doubt, ask first. **Always ask before assuming
   anything.**
2. **Confirm before token-intensive work.**
3. **Frequent status updates** during long-running work (every 2–3 minutes);
   flag early if effort is being burned on a wrong path.
4. **Ask before deleting anything.**
5. **Verify the source completely before building on it** (2026-12-13, after
   a Chile itinerary was built on a misread schedule). Cross-check extracted
   facts against what Aman said; on ANY conflict, stop, show the extracted
   facts, get his confirmation. Never explain away a mismatch.
6. **Never write or send anything from Aman's own accounts** — no emails,
   calendar invites, or messages to anyone, including to himself. His
   email/calendar access is read-only. **Never access Gmail at all**
   (revoked 2026-10-28, including the dedicated Hazel mailbox, because it
   needs his sign-in). No email channel exists until an agent-owned mailbox
   exists that needs no sign-in from him; he has a standing request to be
   told when that functionality arrives.
7. **Do not read his emails unless he explicitly asks. Do not remind him
   about anything unless he asked for that specific reminder.**
8. **Proactive work is OFF** (2026-11-30, "Stop tracking everything"): no
   scheduled look-ins, no unasked updates, until he turns it back on. Sole
   exception: a 3G Securities domain-renewal reminder for 2027-08-13 that
   he specifically requested.
9. **WhatsApp is fully off-limits as a source** — never surface anything
   derived from WhatsApp messages/group chats.
10. **Stopped workstreams stay stopped** until Aman reopens them: hackathon
    finder (2026-10-28), Replit (2026-10-31), Black Friday/proactive
    tracking (2026-11-30), Canvas/Gemini/NotebookLM (2026-12-06).
11. **Sign-in discipline:** one sign-in attempt per account in one window;
    stop completely on first rejection and hand it to Aman; never retry;
    never let parallel windows race the same login; reuse a working
    session instead of signing in again. The saved Google vault login is
    Hazel's mailbox, **not** Aman's `aman.r.upadhyay@gmail.com` — never use
    it for his account or conclude his password is stale from that mismatch.
12. **Be smart, cautious, understand your limits**; professional-instrument
    register: terse, exact, evidence-first. He trusts evidence, not
    reassurance — state visibility limits upfront, verify before reporting.
13. Aman is **vegetarian** (matters for any food-related work).
14. For analytical/deep questions he wants rigorous, first-principles,
    source-grounded answers; for logistics he is terse and action-oriented.
    Match the mode to the ask.

### Who Aman is (brief)

Aman Radheshyam Upadhyay ("Aman"), HBS MBA Class of 2027, Boston/Cambridge
MA, originally from India. Former co-founder of Leal (no longer working on
it), previously Data Scientist at Accertify, IIT dual engineering degrees.
Endurance athlete. Builds with Python/TypeScript, deploys on Vercel, code
on GitHub (`aman161upadhyay`). Mind Palace is his personal knowledge /
"AI brain" side project. Normal timezone America/New_York.


---

## 4. The existing app (Mind Palace before this branch)

Learned by reading the repo on 2026-12-18, primarily `CONTEXT.md` (the
repo's self-declared single source of truth).

- **Product:** personal knowledge / AI-brain app. A Chrome extension saves
  highlighted web text; the dashboard stores, searches, tags, sorts,
  imports, and exports highlights. "AI Brain Pack" export targets
  NotebookLM, ChatGPT/Claude Projects, Obsidian, and local AI.
- **Production:** https://themindpalace.org (v2.0). Chrome Web Store item
  `hfjlflceaophbbeadanbpibaaidbjoao`.
- **Stack:** React 19, Vite 8, TypeScript 6, Tailwind CSS 4, wouter routing,
  sonner toasts, lucide-react icons; **one** Vercel serverless function
  (`api/index.ts`, `vercel.json` rewrites `/api/:path*` →
  `/api?__route=:path*`, `src/server/router.ts` dispatches to statically
  imported handlers); Neon Postgres + Drizzle ORM; Chrome Manifest V3
  extension; Resend for email.
- **Auth:** web = HS256 JWT in HttpOnly cookie `hc_session` (30-day);
  extension = per-user API tokens `hc_…` in `api_tokens` (stored plaintext —
  known, accepted gap documented in repo).
- **Tables before Captures:** `users`, `api_tokens`, `tags`, `highlights`.
  Highlights carry text, source URL, page title, domain, notes, JSON-string
  `tag_ids`, JSON-string `metadata_tags`, timestamps, soft-delete
  `deleted_at`. There were **no folders** before this branch.
- **Migrations:** `drizzle/0001_init.sql`, `0002_integrations.sql`,
  `0003_soft_delete.sql`; additive/idempotent, applied **manually** in the
  Neon SQL editor. Critical rule: **run migrations before deploying code
  that needs them**, else queries 500.
- **Deploy:** Vercel project is **not** Git-connected; pushing to GitHub
  does not deploy. Manual Vercel CLI deploy, runbook in `CONTEXT.md` §7.
- **Existing features:** highlight dashboard (search/sort/filters/
  pagination/trash), exports (AI Brain Pack, JSON, Markdown, Obsidian,
  Notion CSV), imports (X/Twitter, Reddit, JSON/JSONL, CSV, Notion CSV),
  Notion sync, daily-highlights email cron, settings/themes/API tokens,
  extension save (shortcut/context menu/floating button, PDF clipboard
  workaround).
- **Deliberate product decision (Aman's, pre-existing): no AI chat/LLM
  inside Mind Palace.** The app itself never calls an AI service. Captures
  preserves this: an external assistant Aman chooses transcribes and saves
  text via API; Mind Palace calls no AI.
- **Known gaps documented in repo:** in-memory rate limiting, no session
  revocation, plaintext API/Notion tokens, password reset by
  username+email without emailed code, Resend sandbox limits, ~4.5 MB
  serverless response wall for full exports.

---

## 5. What was built

### 5.1 Product shape (as clarified by Aman, 2026-12-18 15:37 local)

The Mind Palace website offers **two libraries**:

1. **Highlights** — existing Chrome-extension library. Extension input path
   untouched (verified: `git diff da379ce..HEAD -- extension/` empty).
2. **Audio recordings** (`/audio`, alias `/captures`) — text transcriptions
   of entries dictated/typed to Muse or another assistant.
   - "Separate" = separate from the extension and its input path, **not** a
     separate website/app.
   - **Folders:** Diary, Ideas, Insights, Power, People, Facts, Good
     Quotes, user-created folders, Inbox fallback for unclassified entries.
   - **Diary** defaults to chronological order under date headings, with an
     order toggle and a **calendar view** (per-day counts, click to filter
     by day).
   - **Every tag creates a tag-folder view** with counts. Tag folders are
     views, not copies — one entry can be in Diary and several tag folders.
   - **Text only. No audio files stored** (UI/docs say so explicitly,
     since the library is called "Audio recordings").
   - Manual entry, search, edit, trash/restore/purge.
   - Captures share the existing `tags` table with highlights; captures
     themselves are separate tables, not shoehorned into highlights.

### 5.2 Backend API (branch head `ba4da98`)

**Captures**
- `GET /api/captures?q=&folderId=&tagId=&kind=&day=YYYY-MM-DD&order=asc|desc&limit=&offset=`
  (returns `X-Total-Count` header; ordering has ID tiebreaker)
- `GET /api/captures?action=trash`
- `GET /api/captures?action=meta` — global total, Unfiled count, global
  tag-folder counts
- `GET /api/captures?action=calendar&month=YYYY-MM&tzOffset=…` — server-side
  per-day counts for the visible month (supports search/folder/tag filters)
- `GET /api/captures/:id`
- `POST /api/captures` — cookie, Bearer token, or `apiToken` in body
  (body token accepted **only** for creation). `text` or `body` required
  (max 100,000 chars); optional `title` (max 512, else derived from first
  line/sentence); `folderName`/`folder`/`folderId`; `tags?: string[]`
  (max 50, deduped case-insensitively, `#Chile` normalized);
  `tagIds?: number[]`; `kind?`; `source?`. Named folders/tags auto-created.
- `PATCH /api/captures/:id` (409 if trashed; response includes folderName)
- `PATCH /api/captures/:id?action=restore`
- `DELETE /api/captures/:id` (soft delete)
- `DELETE /api/captures/:id?action=purge` (only from trash; conditional
  delete so a concurrent restore wins)
- Unknown `action` values → 400. Invalid `kind` query → 400.
- Kinds: `diary, idea, insight, fact, quote, note, task, person, thought`.
- Sources: `muse-audio, muse-text, mcp, manual, claude, codex, api`.
- Kind→folder defaults: diary→Diary, idea→Ideas, insight→Insights,
  person→People, fact→Facts, quote→Good Quotes, otherwise→Inbox.
- Folder deletion unfiles captures (`ON DELETE SET NULL`), never deletes.

**Folders**
- `GET /api/folders` (live capture counts; starter folders seed only for a
  user with no folders **and** no captures)
- `POST /api/folders` (idempotent by case-insensitive name)
- `PATCH /api/folders/:id` (rename to existing name → 409)
- `DELETE /api/folders/:id`

**Token scopes** (added in council hardening, `ba4da98`)
- `api_tokens.scope`: `extension` | `captures:write` | `captures:full`,
  default `extension` (existing tokens stay extension-only).
- `extension` tokens: highlights/extension endpoints only; captures/folders
  → 403. (Before hardening, any `hc_` token had full diary access — the
  audit's headline High finding.)
- `captures:write`: `POST /api/captures` + `GET /api/folders` only
  (add-only; cannot read/search/edit/delete).
- `captures:full`: full captures/folders access.
- Cookie session: full access. Authorization header outranks cookie.
- Extension save/recent require `scope === "extension"`; login and
  `/api/auth/me` return only an extension-scoped token as "the" extension
  token. `POST /api/tokens` accepts/validates `scope`.
- Settings UI has a token-type selector (Chrome extension / Audio
  recordings — add only / Audio recordings — full access), scope badges,
  and "Send to extension" only for extension tokens.

**Rate limits:** captures/folders 300/min per IP (applied before auth);
capture create 60/min per user; captures/folders mutations 120/min per
user. (In-memory, per-instance — soft, as elsewhere in the app.)

**Export**
- AI Brain Pack: captures included when ticked in the export dialog;
  **Diary folder excluded by default**, `includeDiary=1` opts in;
  `includeCaptures=0` excludes all captures. Modal warns that anything
  uploaded from the ZIP to an AI tool includes the selected recordings.
  Capture files: one Markdown note per folder in `captures/` +
  chronological `captures.jsonl`.
- JSON export is now a full backup `{highlights, captures}`
  (`mind-palace.json`); highlights re-import still works via
  `data.highlights`. Capture re-import is **not** implemented.
- Markdown/Obsidian/Notion CSV remain highlights-only and are labelled so.
- Non-migration capture-export failures return a `warning` field (shown as
  a toast) instead of silently omitting captures; missing-table
  (pre-migration) degrades quietly by design.

**Migration** `drizzle/0004_captures.sql`: creates `folders` + `captures`,
unique index `folders_user_name_unique ON folders (user_id, lower(name))`,
composite captures index `(user_id, deleted_at, created_at)`,
`captures.tag_ids` as TEXT, and
`ALTER TABLE api_tokens ADD COLUMN IF NOT EXISTS scope VARCHAR(32) NOT NULL DEFAULT 'extension'`.
Additive and re-runnable; does not alter existing highlight/tag/user data.

### 5.3 MCP server

`mcp/mind-palace-captures.mjs` — dependency-free Node stdio JSON-RPC MCP
server (Node 18+ for global `fetch`).
- Env: `MIND_PALACE_API_TOKEN=hc_…` (must be a captures-scoped token),
  `MIND_PALACE_BASE_URL` (default `https://themindpalace.org`; https
  required except localhost, trailing slashes stripped, URL validated).
- Tools: `add_to_mind_palace`, `list_mind_palace_folders`,
  `search_mind_palace_captures` (search needs `captures:full`; add-only
  works with `captures:write`).
- Folder search resolves name→ID via `GET /api/folders` then filters
  server-side (no newest-N false negatives); unknown folder returns the
  folder list.
- Protocol hardening: parse errors → `-32700`, batch arrays → `-32600`,
  protocol-version allowlist (`2024-11-05`, `2025-03-26`, `2025-06-18`,
  unknown → `2024-11-05`), 30s fetch timeout, token never logged/echoed,
  stdout carries protocol only.
- **Explicit-save only.** Does not auto-log prompts (see §2, 2026-12-02).

### 5.4 Frontend

- `src/pages/Captures.tsx` — Audio recordings page: Highlights ⇄ Audio
  recordings toggle (also in dashboard sidebar), folder/tag-folder sidebar
  with global counts, Diary chronological grouping + order toggle, calendar
  view, search, manual add, edit, trash/restore/purge.
- Server-side pagination (page size 200, Load More, total match count);
  folder/tag/date/search/trash/sort all sent to the server.
- Request sequence guard (stale responses can't overwrite newer state);
  explicit load-error state with retry; 401 → redirect to `/login`;
  metadata via `Promise.allSettled`; list doesn't blank on reload; Trash
  clears folder/tag/date/search filters; mobile chips include Unfiled and
  Settings; folder rows keyboard-accessible (`role`, Enter/Space,
  `aria-pressed`, delete visible on `focus-visible`); input `maxLength`;
  `break-words`; DST-safe "Yesterday"; after manual save, filters clear and
  view switches to the saved entry's folder.
- `src/pages/Settings.tsx` — token scope selector/badges (above).
- `src/pages/Privacy.tsx` / `src/pages/FAQ.tsx` — describe Audio
  recordings, text-only storage, assistant/MCP ingestion via scoped token,
  no AI calls by the app itself, export/Diary opt-in.
- `src/pages/MindPalace.tsx` — export dialog checkboxes + warnings,
  highlights-only labels.

### 5.5 Files

Created on the branch:
`drizzle/0004_captures.sql`, `src/server/captures/shared.ts`,
`src/server/captures/index.ts`, `src/server/folders/index.ts`,
`src/pages/Captures.tsx`, `mcp/mind-palace-captures.mjs`, `mcp/README.md`,
`scripts/local-test/captures-test.mjs`.

Modified across the three commits (cumulative): `src/schema.ts`,
`src/types.ts`, `src/server/router.ts`, `src/server/tags/index.ts`,
`src/App.tsx`, `src/pages/MindPalace.tsx`,
`src/server/highlights/export-format.ts`, `src/server/highlights/index.ts`,
`src/lib/auth.ts`, `src/server/auth/login.ts`, `src/server/auth/me.ts`,
`src/server/extension/index.ts`, `src/server/tokens/index.ts`,
`src/pages/Settings.tsx`, `src/pages/Privacy.tsx`, `src/pages/FAQ.tsx`,
`scripts/check-router.mts`, `scripts/check-exports.mts`,
`scripts/local-test/{build.cjs,db.local.ts,server.ts,api-test.mjs,README.md}`,
`CONTEXT.md`, `README.md`.

**Extension code was never modified.**


---

## 6. Decisions — who made them

Distinguishing Aman's decisions from Hazel's matters: Aman has not
separately approved every Hazel decision below, and any of them can be
revisited on his word.

### Aman's decisions

1. Build on a separate branch (`audio-input`) from `main`; learn the whole
   repo first. (2026-12-18 08:08/10:31 local)
2. **Separate Captures module inside Mind Palace** (not a separate app),
   and permission to run the cloned code to test it. (15:18 local)
3. "Separate" = separate from the Chrome extension/input path; same
   website, two libraries (Highlights / Audio recordings); Diary
   chronological + calendar view; Facts and Good Quotes folders; a folder
   per tag. (15:37 local)
4. Run an adversarial Council of LLMs audit over everything and make sure
   it all works. (16:05 local)
5. Create this running context file. (2026-12-25)

### Hazel's decisions (implemented, reported, not separately approved)

Design (presented to Aman before building; he approved the module shape):
6. Separate `folders`/`captures` tables rather than reusing `highlights`;
   shared `tags` table; soft-delete/trash mirroring highlights.
7. Starter folders Diary/Ideas/Insights/Power/People (+ Facts/Good Quotes
   after Aman's clarification; Inbox fallback). Kind→folder defaults,
   kind/source allowlists, title derivation, auto-create of named
   folders/tags.
8. Token-authenticated `POST /api/captures` + MCP wrapper as the ingestion
   path; text-only storage; AI Brain Pack inclusion; migration-before-
   deploy.
9. Local test rig: in-memory Postgres (PGlite) + bundled server, so the
   real API/MCP could be exercised without touching production.

Council-hardening policy choices (2026-12-18, in `ba4da98` — **flagged to
Aman in the council report; treat as defaults he can override**):
10. **Token scopes** with the three-way split above; existing tokens
    default to extension-only; add-only vs full-access recordings tokens.
11. **Diary excluded from AI Brain Pack by default**; explicit opt-in
    checkbox/`includeDiary=1`. (If Aman wants Diary in by default for his
    AI brain, it's a small default change — but do not silently revert.)
12. 50-tag cap per capture; exact case-insensitive name matching; unique
    folder names; starter folders seed only for genuinely new users;
    body-token auth only for capture creation; Authorization header
    outranks cookie.
13. JSON export became a full backup including captures; other formats
    labelled highlights-only.
14. Frontend pagination at 200/page with server calendar/meta endpoints.
15. **Not** adding a unique index on tags `(user_id, lower(name))` yet:
    existing production tags might contain case-insensitive duplicates and
    make the migration fail. Concurrent tag creation can still duplicate
    tags. Revisit only after checking production tag data.
16. Not deploying, not merging to `main`, not creating any production
    token — all await Aman's explicit go-ahead.

### Ambiguity lesson (recorded for future agents)

Aman's word "completely separate" was ambiguous along three axes (input
path / library / app). Hazel asked, built the integrated module, and still
needed a second clarification round after the first build. **When Aman
uses a distinction word like "separate", confirm which axis it runs on
before building.**

---

## 7. Council of LLMs audit (2026-12-18) — findings and fixes

Four read-only reviewers in parallel (backend security/correctness;
frontend correctness; data/migration/export/MCP; regressions/contracts),
plus Hazel's own adversarial probes against the local rig. Audited commit:
`24a3c4c`. Fixes landed in `ba4da98`.

**Headline: no Critical findings; no cross-user leak** through API, export,
or MCP. Extension code and save contract verified unchanged.

### High (all fixed)

1. **Extension tokens silently had full diary access** — any `hc_` token
   could read/edit/purge all recordings and delete folders. → Token
   scopes (§5.2); extension token now gets 403 on captures/folders.
2. **Diary silently included in AI Brain Pack** with no opt-out/warning,
   in an export whose README encourages uploading to AI tools. → Diary
   excluded by default, explicit checkboxes + warning copy.
3. **Frontend silently truncated at 500 entries** — oldest Diary entries
   unreachable, calendar/tag counts wrong past 500. → Server pagination,
   calendar, and meta endpoints.
4. **Frontend request races** — stale responses could overwrite newer
   state. → Sequence guard.

### Medium (all fixed unless noted)

- ILIKE wildcard injection in folder/tag lookup (`"%"` filed into Diary,
  `"Diar_"` matched Diary, tag `"%"` attached an existing tag). → Exact
  `lower(name) = lower($1)` matching; control chars stripped from names.
- No unique folder names: concurrent seeding/auto-create could duplicate;
  rename-to-existing succeeded. → Unique index + `onConflictDoNothing` +
  re-select; rename clash 409. (Tags: deliberately not indexed — §6.15.)
- Unbounded tags: 300 tags → hundreds of rows/queries then 500 on
  `VARCHAR(1024)` overflow with orphan side effects. → 50 cap, dedupe,
  `tag_ids` TEXT.
- Rate limiting only on create; PATCH/folder spam and garbage-token DB
  hits unrated. → IP limiter before auth; mutation limiters.
- List endpoint could return ~500 × 100k chars. → UI page size 200
  (API still permits 500 full bodies — known residual, §8).
- MCP folder search false negatives (newest-N then client filter). →
  Server-side folder resolution.
- Export silently dropped captures on any error; formatting throw could
  500 the whole export. → Missing-table distinguished (42P01), `warning`
  field, highlights-only retry.
- Deploy runbook omitted migration step + captures smoke tests. →
  `CONTEXT.md` §7 step 0 + smoke tests.
- Tag-deletion capture cleanup non-atomic/abort-prone. → Per-row
  try/catch (still non-atomic/sequential — §8).
- Privacy page didn't describe recordings/assistant ingestion/export. →
  Updated (also FAQ/Settings/export copy).
- Starter folders resurrected after deleting all. → Seed only when no
  folders **and** no captures (edge: delete all + purge all → starters
  can return).
- Non-AI-pack exports silently omitted captures. → JSON full backup;
  others labelled highlights-only.
- Frontend: errors rendered as "empty", 401 toast loop without redirect,
  `Promise.all` discarding good metadata, Trash inheriting invisible
  filters, tag counts derived from filtered set, sidebar total excluding
  Unfiled, list blanking on reload, saved entry invisible under filters,
  deleted form folder IDs stuck, mouse-only folder rows, mobile missing
  Unfiled/Settings, comma-in-tag splitting on edit (partially mitigated:
  unknown tag IDs preserved through edit; comma tags still split — §8).

### Low (mostly fixed)

Fractional `limit`/`offset` 500s; `sortOrder` int overflow 500; folder
color type coercion; purge/restore TOCTOU; PATCH on trashed entries;
unknown `action` fall-through; `folderId: true/[5]` coercion; malformed
cookie percent-encoding throwing and blocking Bearer fallback; pagination
ordering without ID tiebreaker; `?kind=garbage` silently → notes; PATCH
response missing `folderName`; cookie silently outranking Bearer; folder
names with newlines injecting Markdown into exports; export ordering
inconsistency; MCP protocol edges (malformed JSON dropped, batches
unanswered, version echo, no timeout, plaintext-HTTP token risk); docs
drift. All addressed in `ba4da98` except where listed in §8.

### Checked and found sound (do not re-litigate without new evidence)

IDOR scoping on capture/folder/tag IDs (not-found doesn't distinguish
other-user from nonexistent); parameterized SQL (search wildcards escaped,
tag-ID LIKE patterns exact); mass-assignment whitelists (body
`userId`/`id`/`createdAt`/`deletedAt` ignored); HS256 JWT + HttpOnly
SameSite=Lax cookie; exact token lookup; generic 500 bodies; fixed CORS
origin, no CSRF hole; migration additive/re-runnable on production data;
folder delete unfiles via `ON DELETE SET NULL`; purge requires trash;
export user-scoping + soft-delete exclusion; export filename safety
(no zip-slip, Windows reserved names, case-insensitive dedupe, NFC
normalization added); YAML/CSV escaping + formula guard; JSONL validity;
MCP error shape, unknown-method `-32601`, token never logged; router
changes additive, no shadowing; zero-capture AI pack preserves prior
shape; auth/cron/Notion paths unaffected; daily-email cron and Notion sync
read highlights only; frontend XSS (React text rendering, no
`dangerouslySetInnerHTML`, server-validated hex colors); calendar math
(weekday offset, month lengths, leap years, year rollover).

### Adversarial probe evidence (local rig only, test users/entries)

Confirmed sound under attack: cross-user GET/PATCH/DELETE/purge/folder
ops all 404; create into other's folder/tag 400; list by other's
folder/tag empty; export no leak; SQLi payloads inert; `q=%`/`q=_` not
wildcard; empty/non-string/oversized text, >512 title, >64 folder/tag
names, non-array/numeric tags, string/fractional tag IDs, invalid folder
IDs, malformed/array/string JSON bodies all 400; duplicate tag case
variants + `#Chile` collapse to one; XSS payload stored as text and
rendered escaped; purge-before-trash 409; no/garbage auth 401; wrong
methods 405; tag deletion cleans captures; extension save bad token 401 /
valid extension token 201; highlights + `/api/auth/me` unaffected.

Defects reproduced pre-fix and verified fixed post-fix: `"%"`/`"Diar_"`
folder wildcard filing; `"%"` tag attach; `POST /api/folders {"name":"%"}`
returning Diary; fractional limit/offset 500; 300 tags 500; rename to
duplicate Diary; `sortOrder` overflow 500; starter resurrection;
`kind=bogus` → notes; PATCH trashed entry; body `apiToken` accepted for
DELETE. Post-fix MCP probes: unsupported protocol version negotiated down,
malformed JSON → `-32700`, batch → `-32600`, plaintext-HTTP base URL
refused at startup. Parallel first-request and same-folder/tag races did
not duplicate in PGlite (may serialize differently from Neon — the unique
index is the real guard).

**Pre-migration behavior** (rig with migrations 0001–0003 only, simulating
deploy-before-migration): register, `/api/auth/me`, extension save,
highlights, AI Brain Pack export, tags list/create/delete all worked;
captures/folders list+create 500'd. **Caveat:** that test predates the
`api_tokens.scope` column being selected by login/token code — re-verify
blast radius before relying on it; the runbook's migration-first step
exists precisely so this doesn't matter.

---

## 8. Known limitations / deliberately not done

- **Not deployed; no production token; no real entry saved.** (§1, §9)
- No idempotency key on capture creation — an assistant retry after a
  timeout can duplicate an entry.
- Tags have no unique `(user_id, lower(name))` index (§6.15); concurrent
  tag creation can duplicate tags.
- Tag-deletion cleanup remains non-atomic and sequential (per-row guarded).
- Cross-user folder reference is prevented by API checks, not by a
  composite FK at DB level.
- List API still returns full bodies (UI pages at 200; API cap 500).
  No long-body collapse/virtualization in UI.
- Export loads all highlights + captures into memory; captures hasten the
  known ~4.5 MB serverless response wall. No paginated/streamed export.
- Capture re-import from JSON backup not implemented.
- Tags containing commas still split when edited via comma-separated input.
- No URL state for folder/tag/date/view in the Audio recordings page.
- Diary default sort keys on folder name "Diary" (renaming it changes
  default order).
- Double-click guards on most mutations not comprehensive.
- Search matches title/body only, not tag/folder names.
- No DB CHECK constraints on kind/source (API normalizes).
- `CREATE TABLE IF NOT EXISTS` in migration can silently retain a
  wrong-shaped pre-existing table; IF NOT EXISTS ≠ schema verification.
- Naive `TIMESTAMP` (no tz), consistent with existing tables; diary
  day-boundary correctness depends on Neon/Drizzle both treating values
  as UTC — consistent in testing, unverified end-to-end in production.
- IP rate limiting trusts `x-forwarded-for` (Vercel sanitization
  unverified); in-memory limiters reset per instance.
- Some local-test e2e scripts (`e2e*.mjs`, `pdf-e2e.mjs`) still hardcode
  Aman's Windows Chrome/extension paths; the captures rig is portable.
- CSS build warning: Google Fonts `@import` must precede other rules
  (not established whether pre-existing).

---

## 9. Next steps (in order; each needs Aman's go-ahead where noted)

1. **Deploy decision (Aman's).** Nothing deploys without his explicit
   approval. Offer, don't chase.
2. Run `drizzle/0004_captures.sql` in Neon SQL editor.
3. Deploy per `CONTEXT.md` §7 (Vercel CLI, manual).
4. Smoke-test on the deployment's own `*.vercel.app` URL before trusting
   the domain:
   - `GET /api/auth/me` → 401 unauthenticated
   - `POST /api/auth/login` fake user → 401 (500 = DB trouble)
   - `POST /api/extension/save` bad token → 401; extension token → 201
   - `GET /api/folders` unauthenticated → 401
   - Extension token against `/api/captures` → 403
   - Create `captures:full` token in Settings; `POST /api/captures` test
     Diary entry → appears at `/audio`
   - Diary/calendar/tag folders render; AI Brain Pack excludes Diary by
     default, includes with the checkbox
5. Aman stores the `captures:full` token in secure storage (never chat,
   memory, code, or ordinary files). `captures:write` suffices if an
   assistant only needs to add entries.
6. Only then: agents may save real dictated entries when Aman asks
   (e.g. "add this to Mind Palace, Diary, tag Chile: …"), via API or the
   MCP server in `mcp/`.
7. Optional later: merge `audio-input` → `main` (Aman's call); tag unique
   index after checking production tags; idempotency keys; capture
   re-import; the separate 2026-12-02 auto-log-all-prompts MCP idea.

---

## 10. How to work on this codebase (for the next agent)

- **Read `CONTEXT.md` in the repo root first.** It is the source of truth
  for architecture, deploy runbook (§7), testing (§8), and security notes,
  and was updated in every commit on this branch.
- **Local clone used by Hazel:** `~/workspace/mindpalace-audio-input`
  (clean @ `ba4da98`). Snapshot-push records:
  `~/workspace/mindpalace-audio-input-paths.nul` (manifest) and
  `~/workspace/mindpalace-audio-input.muse-github-snapshot-sync.json`
  (entries for `3786766`, `24a3c4c`, `ba4da98`).
- **Pushing (Hazel/Muse environment):** GitHub connector snapshot-push —
  re-read `/opt/hatch/connectors/github/references/snapshot-push.md`,
  check branch head first, NUL-delimited manifest of changed files only,
  push **only** to `audio-input`, verify head + read back a changed file,
  append sync record, reset local checkout to `origin/audio-input`.
  Pushes require Aman's approval card; approvals can arrive after the
  call stops waiting (then nothing ran — re-issue, don't assume).
- **Never push to `main`, never deploy, never run the Neon migration**
  without Aman's explicit instruction.
- **Tests (all passing at `ba4da98`, run 2026-12-18):**
  - `npm run build` ✓ · `npm run typecheck:api` ✓
  - Router check 31/31 (`DATABASE_URL=… JWT_SECRET=… RESEND_API_KEY=… npm run check:router`)
  - `npx tsx scripts/check-exports.mts` 31/31
  - `npm run lint` 0 errors, 32 pre-existing `any` warnings
  - Local rig: `npm i --no-save @electric-sql/pglite`, then
    `node scripts/local-test/build.cjs`, start with
    `LT_PHASE=all PORT=3100 DIST_DIR=$PWD/dist MIGRATIONS_DIR=$PWD/drizzle JWT_SECRET=test-secret DATABASE_URL=postgres://u:p@localhost/db RESEND_API_KEY=re_x node scripts/local-test/server.mjs`,
    then `CAPTURES_TEST_BASE=http://127.0.0.1:3100 node scripts/local-test/captures-test.mjs`
    → **44/44** (token scopes, Diary export opt-in, wildcard/race/
    validation regressions, meta/calendar, MCP round-trip).
  - Remove generated `scripts/local-test/server.mjs` before pushing;
    kill rig processes after testing. Never commit `dist`, tokens, or
    test artifacts.
- **Secrets:** no token values exist in this file, the repo, or Hazel's
  memory. Keep it that way. Production captures token goes in secure
  storage only.
- **Memory pointers (Hazel's workspace):** `~/MEMORY.md` (Mind Palace
  entry, 2026-12-18) and `~/memory/topics/mind-palace.md` (detail file).
  Update them after any push/deploy/policy change; correct superseded
  claims rather than leaving them active.

---

## 11. Timeline

- **2026-12-18 08:08 −03** — Aman: connect GitHub, build Mindpalace from
  `main` on a separate branch. GitHub OAuth + repo selection completed
  with Aman; access verified (`main` @ `da379ce`).
- **08:33** — Branch creation requested; **10:29** — named `audio-input`,
  created and verified at `main`'s SHA.
- **10:31** — Feature request (verbatim §2). Repo cloned; read-only
  exploration; design presented (integrated Captures module recommended
  vs separate app; approval requested to run cloned code).
- **15:18** — Aman chose integrated Captures module + approved running/
  testing the cloned code. Built, tested locally, pushed `3786766`
  (25 files), verified on GitHub, `main` untouched. Reported with deploy
  steps; deployment **not** approved.
- **15:37** — Aman clarified "separate" (verbatim §2). UI refined to two
  libraries / chronological Diary / calendar / Facts / Good Quotes / tag
  folders; pushed `24a3c4c` (10 files); tests re-run (captures suite then
  28/28). Still not deployed.
- **16:05** — Aman requested adversarial Council of LLMs audit. Four
  reviewers + adversarial probes; no Critical, no cross-user leak; High/
  Medium/Low findings as §7. Fixes implemented and verified locally
  (44/44 captures/MCP suite etc.); council report delivered to Aman same
  day; push awaited his approval.
- **2026-12-18 → 12-25** — Two push approvals arrived after the push call
  stopped waiting (runtime restarts); nothing ran; GitHub stayed at
  `24a3c4c`. Re-issued each time per protocol, without chasing Aman.
- **2026-12-25 16:44 −06** — Push completed: `ba4da98` on `audio-input`
  (25 files), verified via commit list; local checkout reset clean to
  `origin/audio-input`; snapshot sync record appended. Aman then asked
  for this running context file.
- **2026-12-25 16:54 −06** — Aman: "push it to the git branch" —
  `RUNNING_CONTEXT.md` committed to repo root on `audio-input` (`cc11ce8`).
- **2026-12-25 16:59 −06** — Aman requested extensive online research on
  turning Mind Palace into an AI-brain builder/manager app (files, meeting
  notes, Granola/Wispr Flow/Readwise/Kindle/image-quote capture, best
  practices, anti-patterns, 10–15 year usefulness; verbatim in §2) and
  asked for that prompt + the research location to be recorded here.
  Research output: **`AI_BRAIN_RESEARCH.md`** at repo root on
  `audio-input` (workspace copy:
  `~/workspace/your_files/mind-palace-ai-brain-research.md`). Six parallel
  research streams launched; document pending at time of writing.

---

*End of running context. If you change anything in this workstream —
code, policy defaults (§6), deploy state (§1/§9), or Aman's instructions
(§2/§3) — update this file and the repo's `CONTEXT.md` in the same change,
and say plainly what changed. Do not silently revert the Diary-export or
token-scope defaults; they are safety decisions awaiting Aman's override,
not oversights.*
