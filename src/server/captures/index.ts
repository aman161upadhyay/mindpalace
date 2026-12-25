import type { VercelRequest, VercelResponse } from "@vercel/node";
import { and, asc, count, desc, eq, gte, ilike, isNotNull, isNull, like, lt, or, type SQL } from "drizzle-orm";
import { db } from "../../lib/db";
import { captures, folders } from "../../schema";
import { applyCors } from "../../lib/cors";
import { rateLimit, getClientIp } from "../../lib/rate-limit";
import {
  SCOPE_ERROR,
  captureScopeAllows,
  deriveTitle,
  getCaptureAuth,
  isValidKind,
  normaliseKind,
  normaliseSource,
  resolveFolder,
  resolveTagIds,
} from "./shared";

// Captures API — the owner's own dictated/typed entries, separate from
// web highlights. Cookie auth (web UI, full) or scoped API-token auth
// (captures:write = add-only, captures:full = read/edit/delete;
// extension tokens get nothing here).
//
//   GET    /api/captures?q=&folderId=&tagId=&kind=&limit=&offset=
//          (X-Total-Count header carries the full match count)
//   GET    /api/captures?action=trash
//   GET    /api/captures?action=meta     (totals + tag-folder counts)
//   GET    /api/captures?action=calendar&month=YYYY-MM&tzOffset=&folderId=&tagId=&q=
//   GET    /api/captures/:id
//   POST   /api/captures { text|body, title?, folderName?|folderId?,
//                          tags?: string[], tagIds?: number[],
//                          kind?, source? }
//   PATCH  /api/captures/:id { title?, body?, folderName?|folderId?,
//                              tags?, tagIds?, kind?, source? }
//   PATCH  /api/captures/:id?action=restore
//   DELETE /api/captures/:id            (soft delete → trash)
//   DELETE /api/captures/:id?action=purge (only from trash)

const MAX_BODY = 100_000;

function withFolderName<T extends { folderId: number | null }>(row: T, folderName: string | null) {
  return { ...row, folderName };
}

function parseTagIdList(raw: string): number[] {
  try {
    const v = JSON.parse(raw || "[]");
    return Array.isArray(v) ? v.filter((n) => Number.isInteger(n)) : [];
  } catch {
    return [];
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (applyCors(req, res)) return;

  try {
    const ip = getClientIp(req.headers);
    if (!rateLimit(`captures-ip:${ip}`, { windowMs: 60_000, max: 300 }).allowed) {
      return res.status(429).json({ error: "Too many requests, please try again later" });
    }

    const isCreate = req.method === "POST" && !req.query.id;
    const authResult = await getCaptureAuth(req, { allowBodyToken: isCreate });
    if ("error" in authResult) return res.status(authResult.status).json({ error: authResult.error });
    const { userId, scope } = authResult.auth;

    const op = isCreate ? "create" : req.method === "GET" ? "read" : "modify";
    if (!captureScopeAllows(scope, op)) return res.status(403).json({ error: SCOPE_ERROR });

    if (op === "modify" && !rateLimit(`captures-modify:${userId}`, { windowMs: 60_000, max: 120 }).allowed) {
      return res.status(429).json({ error: "Too many changes in a minute, please wait" });
    }

    const action = (req.query.action as string) || "";
    const idParam = req.query.id as string | undefined;

    // ── Single capture ────────────────────────────────────────────────────
    if (idParam) {
      const id = Number(idParam);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Invalid capture ID" });

      const existingRows = await db
        .select()
        .from(captures)
        .where(and(eq(captures.id, id), eq(captures.userId, userId)))
        .limit(1);
      if (!existingRows.length) return res.status(404).json({ error: "Capture not found" });
      const existing = existingRows[0];

      if (req.method === "GET") {
        const folder = existing.folderId
          ? await db.select({ name: folders.name }).from(folders).where(eq(folders.id, existing.folderId)).limit(1)
          : [];
        return res.status(200).json(withFolderName(existing, folder[0]?.name ?? null));
      }

      if (req.method === "PATCH") {
        if (action === "restore") {
          await db
            .update(captures)
            .set({ deletedAt: null, updatedAt: new Date() })
            .where(and(eq(captures.id, id), eq(captures.userId, userId)));
          return res.status(200).json({ success: true });
        }
        if (action) return res.status(400).json({ error: `Unknown action: ${action}` });
        if (existing.deletedAt) {
          return res.status(409).json({ error: "Restore this capture from the trash before editing it" });
        }
        const body = req.body ?? {};
        const update: Record<string, unknown> = { updatedAt: new Date() };

        const text = body.body ?? body.text;
        if (text !== undefined) {
          if (typeof text !== "string" || !text.trim() || text.length > MAX_BODY) {
            return res.status(400).json({ error: `Text must be 1–${MAX_BODY} characters` });
          }
          update.body = text;
        }
        if (body.title !== undefined) {
          if (typeof body.title !== "string" || body.title.length > 512) {
            return res.status(400).json({ error: "Title must be 512 characters or fewer" });
          }
          update.title = body.title;
        }
        if (body.kind !== undefined) update.kind = normaliseKind(body.kind);
        if (body.source !== undefined) update.source = normaliseSource(body.source, existing.source);
        if (body.folderId !== undefined || body.folderName !== undefined) {
          if (body.folderId === null && !body.folderName) {
            update.folderId = null;
          } else if (body.folderId === "" && !body.folderName) {
            return res.status(400).json({ error: "folderId must be a positive integer or null" });
          } else {
            const resolved = await resolveFolder(userId, {
              folderId: body.folderId,
              folderName: body.folderName,
              allowUnfiled: true,
            });
            if ("error" in resolved) return res.status(400).json({ error: resolved.error });
            update.folderId = resolved.folderId;
          }
        }
        if (body.tagIds !== undefined || body.tags !== undefined) {
          const resolved = await resolveTagIds(userId, { tagIds: body.tagIds, tags: body.tags });
          if ("error" in resolved) return res.status(400).json({ error: resolved.error });
          update.tagIds = JSON.stringify(resolved.tagIds);
        }

        const updated = await db
          .update(captures)
          .set(update)
          .where(and(eq(captures.id, id), eq(captures.userId, userId), isNull(captures.deletedAt)))
          .returning();
        if (!updated.length) return res.status(404).json({ error: "Capture not found" });
        const folder = updated[0].folderId
          ? await db.select({ name: folders.name }).from(folders).where(eq(folders.id, updated[0].folderId)).limit(1)
          : [];
        return res.status(200).json(withFolderName(updated[0], folder[0]?.name ?? null));
      }

      if (req.method === "DELETE") {
        if (action === "purge") {
          // Conditional delete: a concurrent restore wins, never purges live.
          const deleted = await db
            .delete(captures)
            .where(and(eq(captures.id, id), eq(captures.userId, userId), isNotNull(captures.deletedAt)))
            .returning({ id: captures.id });
          if (!deleted.length) {
            return res.status(409).json({ error: "Capture must be in the trash before it can be deleted permanently" });
          }
        } else if (!action) {
          await db
            .update(captures)
            .set({ deletedAt: new Date(), updatedAt: new Date() })
            .where(and(eq(captures.id, id), eq(captures.userId, userId), isNull(captures.deletedAt)));
        } else {
          return res.status(400).json({ error: `Unknown action: ${action}` });
        }
        return res.status(200).json({ success: true });
      }

      return res.status(405).json({ error: "Method not allowed" });
    }

    // ── Meta: totals + tag-folder counts (global, not page-limited) ──────
    if (req.method === "GET" && action === "meta") {
      const rows = await db
        .select({ folderId: captures.folderId, tagIds: captures.tagIds })
        .from(captures)
        .where(and(eq(captures.userId, userId), isNull(captures.deletedAt)));
      const tagCounts: Record<string, number> = {};
      let unfiled = 0;
      for (const row of rows) {
        if (row.folderId === null) unfiled++;
        for (const tagId of parseTagIdList(row.tagIds)) {
          tagCounts[tagId] = (tagCounts[tagId] ?? 0) + 1;
        }
      }
      return res.status(200).json({ total: rows.length, unfiled, tagCounts });
    }

    // ── Calendar: per-day counts for one month, server-side ──────────────
    if (req.method === "GET" && action === "calendar") {
      const monthParam = typeof req.query.month === "string" ? req.query.month : "";
      const match = /^(\d{4})-(\d{2})$/.exec(monthParam);
      if (!match) return res.status(400).json({ error: "month must be YYYY-MM" });
      const year = Number(match[1]);
      const month = Number(match[2]);
      if (month < 1 || month > 12) return res.status(400).json({ error: "month must be YYYY-MM" });
      const tzOffsetRaw = Number(req.query.tzOffset);
      const tzOffset = Number.isFinite(tzOffsetRaw) ? Math.min(Math.max(Math.floor(tzOffsetRaw), -840), 720) : 0;

      const conditions: SQL[] = [
        eq(captures.userId, userId),
        isNull(captures.deletedAt),
        // Widen by two days; exact local-day bucketing happens below.
        gte(captures.createdAt, new Date(Date.UTC(year, month - 1, 1) - 2 * 86_400_000)),
        lt(captures.createdAt, new Date(Date.UTC(year, month, 1) + 2 * 86_400_000)),
      ];
      const filterError = applyListFilters(req, conditions);
      if (filterError) return res.status(400).json({ error: filterError });

      const rows = await db
        .select({ createdAt: captures.createdAt })
        .from(captures)
        .where(and(...conditions));
      const days: Record<string, number> = {};
      for (const row of rows) {
        const local = new Date(new Date(row.createdAt).getTime() - tzOffset * 60_000);
        if (local.getUTCFullYear() !== year || local.getUTCMonth() !== month - 1) continue;
        const key = `${year}-${String(month).padStart(2, "0")}-${String(local.getUTCDate()).padStart(2, "0")}`;
        days[key] = (days[key] ?? 0) + 1;
      }
      return res.status(200).json({ month: monthParam, days });
    }

    // ── List / search ─────────────────────────────────────────────────────
    if (req.method === "GET") {
      if (action && action !== "trash") return res.status(400).json({ error: `Unknown action: ${action}` });
      const conditions: SQL[] = [
        eq(captures.userId, userId),
        action === "trash" ? isNotNull(captures.deletedAt) : isNull(captures.deletedAt),
      ];
      const filterError = applyListFilters(req, conditions);
      if (filterError) return res.status(400).json({ error: filterError });

      const limit = Math.min(Math.max(Math.floor(Number(req.query.limit)) || 100, 1), 500);
      const offset = Math.min(Math.max(Math.floor(Number(req.query.offset)) || 0, 0), 1_000_000);

      const chronological = req.query.order === "asc";
      const [rows, totalRows] = await Promise.all([
        db
          .select({ capture: captures, folderName: folders.name })
          .from(captures)
          .leftJoin(folders, eq(captures.folderId, folders.id))
          .where(and(...conditions))
          .orderBy(
            chronological ? asc(captures.createdAt) : desc(captures.createdAt),
            chronological ? asc(captures.id) : desc(captures.id)
          )
          .limit(limit)
          .offset(offset),
        db.select({ value: count() }).from(captures).where(and(...conditions)),
      ]);

      res.setHeader("X-Total-Count", String(totalRows[0]?.value ?? rows.length));
      return res.status(200).json(rows.map((r) => withFolderName(r.capture, r.folderName)));
    }

    // ── Create (web UI, Muse, MCP — this is the audio-input endpoint) ───
    if (req.method === "POST") {
      if (!rateLimit(`captures-create:${userId}`, { windowMs: 60_000, max: 60 }).allowed) {
        return res.status(429).json({ error: "Too many captures in a minute, please wait" });
      }

      const body = req.body ?? {};
      const text = body.body ?? body.text;
      if (typeof text !== "string" || !text.trim()) {
        return res.status(400).json({ error: "Text is required" });
      }
      if (text.length > MAX_BODY) {
        return res.status(400).json({ error: `Text exceeds ${MAX_BODY} character limit` });
      }
      if (body.title !== undefined && (typeof body.title !== "string" || body.title.length > 512)) {
        return res.status(400).json({ error: "Title must be 512 characters or fewer" });
      }

      const kind = normaliseKind(body.kind);
      const source = normaliseSource(body.source);
      const folder = await resolveFolder(userId, {
        folderId: body.folderId,
        folderName: body.folderName ?? body.folder,
        kind,
      });
      if ("error" in folder) return res.status(400).json({ error: folder.error });

      const tagResult = await resolveTagIds(userId, { tagIds: body.tagIds, tags: body.tags });
      if ("error" in tagResult) return res.status(400).json({ error: tagResult.error });

      const inserted = await db
        .insert(captures)
        .values({
          userId,
          folderId: folder.folderId,
          title: (typeof body.title === "string" && body.title.trim()) || deriveTitle(text),
          body: text,
          kind,
          source,
          tagIds: JSON.stringify(tagResult.tagIds),
        })
        .returning();

      const folderRow = folder.folderId
        ? await db.select({ name: folders.name }).from(folders).where(eq(folders.id, folder.folderId)).limit(1)
        : [];
      return res.status(201).json(withFolderName(inserted[0], folderRow[0]?.name ?? null));
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (err: unknown) {
    console.error("[captures] Error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
}

/** Shared q/folderId/tagId/kind filters for list + calendar. Returns an error string or null. */
function applyListFilters(req: VercelRequest, conditions: SQL[]): string | null {
  const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 500) : "";
  if (q) {
    const pattern = `%${q.replace(/[%_\\]/g, "\\$&")}%`;
    conditions.push(or(ilike(captures.title, pattern), ilike(captures.body, pattern)) as SQL);
  }
  if (req.query.folderId !== undefined && req.query.folderId !== "") {
    if (req.query.folderId === "none") {
      conditions.push(isNull(captures.folderId));
    } else {
      const folderId = Number(req.query.folderId);
      if (!Number.isInteger(folderId) || folderId <= 0) return "folderId must be a positive integer";
      conditions.push(eq(captures.folderId, folderId));
    }
  }
  if (typeof req.query.day === "string" && req.query.day) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(req.query.day);
    if (!match) return "day must be YYYY-MM-DD";
    const tzOffsetRaw = Number(req.query.tzOffset);
    const tzOffset = Number.isFinite(tzOffsetRaw) ? Math.min(Math.max(Math.floor(tzOffsetRaw), -840), 720) : 0;
    const start = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) + tzOffset * 60_000);
    conditions.push(gte(captures.createdAt, start), lt(captures.createdAt, new Date(start.getTime() + 86_400_000)));
  }
  if (req.query.kind) {
    if (!isValidKind(req.query.kind)) return "kind is not a known capture kind";
    conditions.push(eq(captures.kind, normaliseKind(req.query.kind)));
  }
  if (req.query.tagId) {
    const tagId = Number(req.query.tagId);
    if (!Number.isInteger(tagId) || tagId <= 0) return "tagId must be a positive integer";
    conditions.push(
      or(
        like(captures.tagIds, `[${tagId}]`),
        like(captures.tagIds, `[${tagId},%`),
        like(captures.tagIds, `%,${tagId}]`),
        like(captures.tagIds, `%,${tagId},%`)
      ) as SQL
    );
  }
  return null;
}
