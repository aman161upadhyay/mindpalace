import type { VercelRequest, VercelResponse } from "@vercel/node";
import { and, desc, eq, ilike, isNotNull, isNull, like, or, type SQL } from "drizzle-orm";
import { db } from "../../lib/db";
import { captures, folders } from "../../schema";
import { applyCors } from "../../lib/cors";
import { rateLimit, getClientIp } from "../../lib/rate-limit";
import {
  deriveTitle,
  getCaptureUserId,
  normaliseKind,
  normaliseSource,
  resolveFolder,
  resolveTagIds,
} from "./shared";

// Captures API — the owner's own dictated/typed entries, separate from
// web highlights. Cookie auth (web UI) or API-token auth (Muse / MCP).
//
//   GET    /api/captures?q=&folderId=&tagId=&kind=&limit=&offset=
//   GET    /api/captures?action=trash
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

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (applyCors(req, res)) return;

  try {
    const userId = await getCaptureUserId(req);
    if (!userId) return res.status(401).json({ error: "Not authenticated" });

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

      if (req.method === "PATCH" && action === "restore") {
        await db
          .update(captures)
          .set({ deletedAt: null, updatedAt: new Date() })
          .where(and(eq(captures.id, id), eq(captures.userId, userId)));
        return res.status(200).json({ success: true });
      }

      if (req.method === "PATCH") {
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
          .where(and(eq(captures.id, id), eq(captures.userId, userId)))
          .returning();
        return res.status(200).json(updated[0]);
      }

      if (req.method === "DELETE") {
        if (action === "purge") {
          if (!existing.deletedAt) {
            return res.status(409).json({ error: "Capture must be in the trash before it can be deleted permanently" });
          }
          await db.delete(captures).where(and(eq(captures.id, id), eq(captures.userId, userId)));
        } else {
          await db
            .update(captures)
            .set({ deletedAt: new Date(), updatedAt: new Date() })
            .where(and(eq(captures.id, id), eq(captures.userId, userId)));
        }
        return res.status(200).json({ success: true });
      }

      return res.status(405).json({ error: "Method not allowed" });
    }

    // ── List / search ─────────────────────────────────────────────────────
    if (req.method === "GET") {
      const conditions: SQL[] = [
        eq(captures.userId, userId),
        action === "trash" ? isNotNull(captures.deletedAt) : isNull(captures.deletedAt),
      ];

      const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
      if (q) {
        const pattern = `%${q.replace(/[%_\\]/g, "\\$&")}%`;
        conditions.push(or(ilike(captures.title, pattern), ilike(captures.body, pattern)) as SQL);
      }
      if (req.query.folderId !== undefined && req.query.folderId !== "") {
        if (req.query.folderId === "none") {
          conditions.push(isNull(captures.folderId));
        } else {
          const folderId = Number(req.query.folderId);
          if (!Number.isInteger(folderId) || folderId <= 0) {
            return res.status(400).json({ error: "folderId must be a positive integer" });
          }
          conditions.push(eq(captures.folderId, folderId));
        }
      }
      if (req.query.kind) conditions.push(eq(captures.kind, normaliseKind(req.query.kind)));
      if (req.query.tagId) {
        const tagId = Number(req.query.tagId);
        if (!Number.isInteger(tagId) || tagId <= 0) {
          return res.status(400).json({ error: "tagId must be a positive integer" });
        }
        conditions.push(
          or(
            like(captures.tagIds, `[${tagId}]`),
            like(captures.tagIds, `[${tagId},%`),
            like(captures.tagIds, `%,${tagId}]`),
            like(captures.tagIds, `%,${tagId},%`)
          ) as SQL
        );
      }

      const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 500);
      const offset = Math.max(Number(req.query.offset) || 0, 0);

      const rows = await db
        .select({ capture: captures, folderName: folders.name })
        .from(captures)
        .leftJoin(folders, eq(captures.folderId, folders.id))
        .where(and(...conditions))
        .orderBy(desc(captures.createdAt))
        .limit(limit)
        .offset(offset);

      return res.status(200).json(rows.map((r) => withFolderName(r.capture, r.folderName)));
    }

    // ── Create (web UI, Muse, MCP — this is the audio-input endpoint) ───
    if (req.method === "POST") {
      const ip = getClientIp(req.headers);
      if (!rateLimit(`captures-create-ip:${ip}`, { windowMs: 60_000, max: 300 }).allowed) {
        return res.status(429).json({ error: "Too many requests, please try again later" });
      }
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
