import type { VercelRequest } from "@vercel/node";
import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "../../lib/db";
import { getAuthUserIdFromVercelReq } from "../../lib/auth";
import { apiTokens, captures, folders, tags } from "../../schema";

// Shared helpers for the Captures module (folders + captures).
// Auth mirrors the rest of the app: the web UI uses the session cookie,
// assistants / MCP clients use a per-user API token (Settings → API tokens)
// as `Authorization: Bearer hc_…`.
//
// Token scopes (migration 0004): a token only grants its own surface.
//   extension      — Chrome extension save/recent only; NO diary access
//   captures:write — POST /api/captures + GET /api/folders (add-only)
//   captures:full  — full captures/folders access (read, edit, delete)
// The session cookie is always full access.

export const CAPTURE_KINDS = ["diary", "idea", "insight", "fact", "quote", "note", "task", "person", "thought"] as const;
export const CAPTURE_SOURCES = ["muse-audio", "muse-text", "mcp", "manual", "claude", "codex", "api"] as const;
export const TOKEN_SCOPES = ["extension", "captures:write", "captures:full"] as const;
export const MAX_TAGS_PER_CAPTURE = 50;

export const DEFAULT_FOLDERS: { name: string; color: string }[] = [
  { name: "Diary", color: "#f59e0b" },
  { name: "Ideas", color: "#6366f1" },
  { name: "Insights", color: "#10b981" },
  { name: "Power", color: "#ef4444" },
  { name: "People", color: "#ec4899" },
  { name: "Facts", color: "#06b6d4" },
  { name: "Good Quotes", color: "#8b5cf6" },
];

const KIND_TO_FOLDER: Record<string, string> = {
  diary: "Diary",
  idea: "Ideas",
  insight: "Insights",
  person: "People",
  fact: "Facts",
  quote: "Good Quotes",
};

export interface CaptureAuth {
  userId: number;
  /** "cookie" = web UI session (full access); otherwise the token scope. */
  scope: "cookie" | (typeof TOKEN_SCOPES)[number];
}

/**
 * Resolve the caller. An Authorization header, when present, wins over the
 * session cookie so an MCP token can never silently act as a different
 * signed-in account. `apiToken` in the body is accepted only where the
 * caller explicitly allows it (capture creation, extension-style).
 * Returns { auth } or { status, error }.
 */
export async function getCaptureAuth(
  req: VercelRequest,
  opts: { allowBodyToken?: boolean } = {}
): Promise<{ auth: CaptureAuth } | { status: number; error: string }> {
  const authHeader = req.headers.authorization || "";
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const bodyToken =
    opts.allowBodyToken &&
    req.body &&
    typeof req.body === "object" &&
    typeof (req.body as { apiToken?: unknown }).apiToken === "string"
      ? ((req.body as { apiToken: string }).apiToken)
      : "";
  const token = bearer || bodyToken;

  if (token) {
    const rows = await db.select().from(apiTokens).where(eq(apiTokens.token, token)).limit(1);
    if (!rows.length) return { status: 401, error: "Invalid API token" };
    const scope = (TOKEN_SCOPES as readonly string[]).includes(rows[0].scope)
      ? (rows[0].scope as CaptureAuth["scope"])
      : "extension";
    return { auth: { userId: rows[0].userId, scope } };
  }

  const cookieUserId = await getAuthUserIdFromVercelReq(req);
  if (cookieUserId) return { auth: { userId: cookieUserId, scope: "cookie" } };
  return { status: 401, error: "Not authenticated" };
}

/** May this caller perform a captures/folders operation? */
export function captureScopeAllows(
  scope: CaptureAuth["scope"],
  op: "read" | "create" | "modify" | "folders-read"
): boolean {
  if (scope === "cookie" || scope === "captures:full") return true;
  if (scope === "captures:write") return op === "create" || op === "folders-read";
  return false; // extension tokens never touch captures
}

export const SCOPE_ERROR =
  "This API token cannot access Audio recordings. Create a captures token in Settings → API tokens.";

/** Strip control characters (incl. newlines) from folder/tag names. */
export function cleanName(raw: string): string {
  // eslint-disable-next-line no-control-regex -- control characters are exactly what must be removed
  return raw.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Create the starter folders the first time a user opens Captures.
 * Seeded only for a genuinely new captures user (no folders AND no
 * captures), so deleting every folder later does not resurrect them.
 * Race-safe via the (user_id, lower(name)) unique index.
 */
export async function ensureDefaultFolders(userId: number) {
  const existing = await db
    .select({ id: folders.id })
    .from(folders)
    .where(eq(folders.userId, userId))
    .limit(1);
  if (existing.length) return;
  const existingCaptures = await db
    .select({ id: captures.id })
    .from(captures)
    .where(eq(captures.userId, userId))
    .limit(1);
  if (existingCaptures.length) return;
  await db
    .insert(folders)
    .values(DEFAULT_FOLDERS.map((f, i) => ({ userId, name: f.name, color: f.color, sortOrder: i })))
    .onConflictDoNothing();
}

export async function listFolders(userId: number) {
  await ensureDefaultFolders(userId);
  return db
    .select()
    .from(folders)
    .where(eq(folders.userId, userId))
    .orderBy(asc(folders.sortOrder), asc(folders.name));
}

export async function findFolderByName(userId: number, name: string) {
  // Exact case-insensitive equality — never ILIKE, so "%"/"_" in a name
  // cannot match an unrelated folder.
  const rows = await db
    .select()
    .from(folders)
    .where(and(eq(folders.userId, userId), sql`lower(${folders.name}) = lower(${name})`))
    .limit(1);
  return rows[0] ?? null;
}

/**
 * Resolve a folder from an id or a name (creating it if named and missing).
 * With neither, fall back to the kind's folder, else "Inbox", so a capture
 * dictated to an assistant always lands somewhere visible.
 * Returns { folderId } or { error }.
 */
export async function resolveFolder(
  userId: number,
  input: { folderId?: unknown; folderName?: unknown; kind?: string; allowUnfiled?: boolean }
): Promise<{ folderId: number | null } | { error: string }> {
  if (input.folderId !== undefined && input.folderId !== null && input.folderId !== "") {
    const id =
      typeof input.folderId === "number"
        ? input.folderId
        : typeof input.folderId === "string" && /^\d+$/.test(input.folderId.trim())
          ? Number(input.folderId)
          : NaN;
    if (!Number.isInteger(id) || id <= 0) return { error: "folderId must be a positive integer" };
    const rows = await db
      .select({ id: folders.id })
      .from(folders)
      .where(and(eq(folders.id, id), eq(folders.userId, userId)))
      .limit(1);
    if (!rows.length) return { error: "Folder not found" };
    return { folderId: id };
  }

  if (input.folderName !== undefined && typeof input.folderName !== "string") {
    return { error: "folderName must be a string" };
  }
  let name = typeof input.folderName === "string" ? cleanName(input.folderName) : "";
  if (!name && !input.allowUnfiled) {
    name = (input.kind && KIND_TO_FOLDER[input.kind]) || "Inbox";
  }
  if (!name) return { folderId: null };
  if (name.length > 64) return { error: "Folder name must be 64 characters or fewer" };

  await ensureDefaultFolders(userId);
  const existing = await findFolderByName(userId, name);
  if (existing) return { folderId: existing.id };

  const preset = DEFAULT_FOLDERS.find((f) => f.name.toLowerCase() === name.toLowerCase());
  const inserted = await db
    .insert(folders)
    .values({ userId, name, color: preset?.color ?? "#6366f1", sortOrder: 100 })
    .onConflictDoNothing()
    .returning();
  if (inserted.length) return { folderId: inserted[0].id };
  // Lost a create race — the folder exists now.
  const raced = await findFolderByName(userId, name);
  if (raced) return { folderId: raced.id };
  return { error: "Could not create folder" };
}

/**
 * Resolve tag ids from ids and/or names, creating named tags that don't
 * exist yet (case-insensitive match), reusing the existing tags table.
 * Capped and deduped so one request cannot spam the tags table.
 */
export async function resolveTagIds(
  userId: number,
  input: { tagIds?: unknown; tags?: unknown }
): Promise<{ tagIds: number[] } | { error: string }> {
  const ids = new Set<number>();

  if (input.tagIds !== undefined) {
    if (!Array.isArray(input.tagIds) || !input.tagIds.every((t) => Number.isInteger(t) && (t as number) > 0)) {
      return { error: "tagIds must be an array of positive integers" };
    }
    if (input.tagIds.length > MAX_TAGS_PER_CAPTURE) {
      return { error: `At most ${MAX_TAGS_PER_CAPTURE} tags per capture` };
    }
    if (input.tagIds.length) {
      const owned = await db.select({ id: tags.id }).from(tags).where(eq(tags.userId, userId));
      const ownedIds = new Set(owned.map((t) => t.id));
      for (const id of input.tagIds as number[]) {
        if (!ownedIds.has(id)) return { error: `Tag ${id} not found` };
        ids.add(id);
      }
    }
  }

  if (input.tags !== undefined) {
    if (!Array.isArray(input.tags) || !input.tags.every((t) => typeof t === "string")) {
      return { error: "tags must be an array of tag names" };
    }
    const names: string[] = [];
    const seen = new Set<string>();
    for (const raw of input.tags as string[]) {
      const name = cleanName(raw.replace(/^#/, ""));
      if (!name) continue;
      if (name.length > 64) return { error: "Tag names must be 64 characters or fewer" };
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      names.push(name);
    }
    if (names.length + ids.size > MAX_TAGS_PER_CAPTURE) {
      return { error: `At most ${MAX_TAGS_PER_CAPTURE} tags per capture` };
    }
    for (const name of names) {
      const existing = await db
        .select()
        .from(tags)
        .where(and(eq(tags.userId, userId), sql`lower(${tags.name}) = lower(${name})`))
        .limit(1);
      if (existing.length) {
        ids.add(existing[0].id);
      } else {
        const inserted = await db.insert(tags).values({ userId, name }).returning();
        ids.add(inserted[0].id);
      }
    }
  }

  return { tagIds: [...ids] };
}

export function normaliseKind(value: unknown): string {
  const kind = typeof value === "string" ? value.trim().toLowerCase() : "";
  return (CAPTURE_KINDS as readonly string[]).includes(kind) ? kind : "note";
}

export function isValidKind(value: unknown): boolean {
  return typeof value === "string" && (CAPTURE_KINDS as readonly string[]).includes(value.trim().toLowerCase());
}

export function normaliseSource(value: unknown, fallback = "manual"): string {
  const source = typeof value === "string" ? value.trim().toLowerCase() : "";
  return (CAPTURE_SOURCES as readonly string[]).includes(source) ? source : fallback;
}

/** A short title from the first line/sentence when none was given. */
export function deriveTitle(body: string): string {
  const firstLine = body.trim().split(/\r?\n/)[0]?.trim() ?? "";
  const sentence = firstLine.split(/(?<=[.!?])\s/)[0] ?? firstLine;
  const title = sentence.length > 80 ? sentence.slice(0, 77).trimEnd() + "…" : sentence;
  return title || "Untitled capture";
}
