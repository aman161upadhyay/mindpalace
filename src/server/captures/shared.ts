import type { VercelRequest } from "@vercel/node";
import { and, asc, eq, ilike } from "drizzle-orm";
import { db } from "../../lib/db";
import { getAuthUserIdFromVercelReq } from "../../lib/auth";
import { apiTokens, folders, tags } from "../../schema";

// Shared helpers for the Captures module (folders + captures).
// Auth mirrors the rest of the app: the web UI uses the session cookie,
// assistants / MCP clients use a per-user API token (Settings → API tokens)
// as `Authorization: Bearer hc_…` (or `apiToken` in a POST body, like the
// Chrome extension save endpoint).

export const CAPTURE_KINDS = ["diary", "idea", "insight", "fact", "quote", "note", "task", "person", "thought"] as const;
export const CAPTURE_SOURCES = ["muse-audio", "muse-text", "mcp", "manual", "claude", "codex", "api"] as const;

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

export async function getCaptureUserId(req: VercelRequest): Promise<number | null> {
  const cookieUserId = await getAuthUserIdFromVercelReq(req);
  if (cookieUserId) return cookieUserId;

  const authHeader = req.headers.authorization || "";
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const bodyToken =
    req.body && typeof req.body === "object" && typeof (req.body as { apiToken?: unknown }).apiToken === "string"
      ? ((req.body as { apiToken: string }).apiToken)
      : "";
  const token = bearer || bodyToken;
  if (!token) return null;

  const rows = await db.select().from(apiTokens).where(eq(apiTokens.token, token)).limit(1);
  return rows.length ? rows[0].userId : null;
}

/** Create the starter folders the first time a user opens Captures. */
export async function ensureDefaultFolders(userId: number) {
  const existing = await db
    .select({ id: folders.id })
    .from(folders)
    .where(eq(folders.userId, userId))
    .limit(1);
  if (existing.length) return;
  await db.insert(folders).values(
    DEFAULT_FOLDERS.map((f, i) => ({ userId, name: f.name, color: f.color, sortOrder: i }))
  );
}

export async function listFolders(userId: number) {
  await ensureDefaultFolders(userId);
  return db
    .select()
    .from(folders)
    .where(eq(folders.userId, userId))
    .orderBy(asc(folders.sortOrder), asc(folders.name));
}

async function findFolderByName(userId: number, name: string) {
  const rows = await db
    .select()
    .from(folders)
    .where(and(eq(folders.userId, userId), ilike(folders.name, name)))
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
    const id = Number(input.folderId);
    if (!Number.isInteger(id) || id <= 0) return { error: "folderId must be a positive integer" };
    const rows = await db
      .select({ id: folders.id })
      .from(folders)
      .where(and(eq(folders.id, id), eq(folders.userId, userId)))
      .limit(1);
    if (!rows.length) return { error: "Folder not found" };
    return { folderId: id };
  }

  let name = typeof input.folderName === "string" ? input.folderName.trim() : "";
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
    .returning();
  return { folderId: inserted[0].id };
}

/**
 * Resolve tag ids from ids and/or names, creating named tags that don't
 * exist yet (case-insensitive match), reusing the existing tags table.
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
    for (const raw of input.tags as string[]) {
      const name = raw.trim().replace(/^#/, "");
      if (!name) continue;
      if (name.length > 64) return { error: "Tag names must be 64 characters or fewer" };
      const existing = await db
        .select()
        .from(tags)
        .where(and(eq(tags.userId, userId), ilike(tags.name, name)))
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
