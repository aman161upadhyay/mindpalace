import type { VercelRequest, VercelResponse } from "@vercel/node";
import { and, eq, ilike, isNull, sql } from "drizzle-orm";
import { db } from "../../lib/db";
import { captures, folders } from "../../schema";
import { applyCors } from "../../lib/cors";
import { getCaptureUserId, listFolders } from "../captures/shared";

// Capture folders API (cookie or API-token auth, like /api/captures).
//   GET    /api/folders            (with live capture counts)
//   POST   /api/folders { name, color?, sortOrder? }  (idempotent by name)
//   PATCH  /api/folders/:id { name?, color?, sortOrder? }
//   DELETE /api/folders/:id        (captures become unfiled, never deleted)

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (applyCors(req, res)) return;

  try {
    const userId = await getCaptureUserId(req);
    if (!userId) return res.status(401).json({ error: "Not authenticated" });

    const idParam = req.query.id as string | undefined;

    if (idParam) {
      const id = Number(idParam);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Invalid folder ID" });

      const existing = await db
        .select()
        .from(folders)
        .where(and(eq(folders.id, id), eq(folders.userId, userId)))
        .limit(1);
      if (!existing.length) return res.status(404).json({ error: "Folder not found" });

      if (req.method === "PATCH") {
        const body = req.body ?? {};
        const update: Record<string, unknown> = { updatedAt: new Date() };
        if (body.name !== undefined) {
          if (typeof body.name !== "string" || !body.name.trim() || body.name.trim().length > 64) {
            return res.status(400).json({ error: "Folder name must be 1–64 characters" });
          }
          update.name = body.name.trim();
        }
        if (body.color !== undefined) {
          if (typeof body.color !== "string" || !/^#[0-9a-fA-F]{6}$/.test(body.color)) {
            return res.status(400).json({ error: "Color must be a valid hex color (e.g. #6366f1)" });
          }
          update.color = body.color;
        }
        if (body.sortOrder !== undefined) {
          if (!Number.isInteger(body.sortOrder)) {
            return res.status(400).json({ error: "sortOrder must be an integer" });
          }
          update.sortOrder = body.sortOrder;
        }
        const updated = await db
          .update(folders)
          .set(update)
          .where(and(eq(folders.id, id), eq(folders.userId, userId)))
          .returning();
        return res.status(200).json(updated[0]);
      }

      if (req.method === "DELETE") {
        // FK is ON DELETE SET NULL: captures survive as unfiled.
        await db.delete(folders).where(and(eq(folders.id, id), eq(folders.userId, userId)));
        return res.status(200).json({ success: true });
      }

      return res.status(405).json({ error: "Method not allowed" });
    }

    if (req.method === "GET") {
      const userFolders = await listFolders(userId);
      const counts = await db
        .select({ folderId: captures.folderId, count: sql<number>`count(*)` })
        .from(captures)
        .where(and(eq(captures.userId, userId), isNull(captures.deletedAt)))
        .groupBy(captures.folderId);
      const countByFolder = new Map(counts.map((c) => [c.folderId, Number(c.count)]));
      return res.status(200).json(
        userFolders.map((f) => ({ ...f, captureCount: countByFolder.get(f.id) ?? 0 }))
      );
    }

    if (req.method === "POST") {
      const body = req.body ?? {};
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (!name || name.length > 64) {
        return res.status(400).json({ error: "Folder name must be 1–64 characters" });
      }
      const color = body.color || "#6366f1";
      if (!/^#[0-9a-fA-F]{6}$/.test(color)) {
        return res.status(400).json({ error: "Color must be a valid hex color (e.g. #6366f1)" });
      }

      await listFolders(userId); // ensure starter folders exist first
      const existing = await db
        .select()
        .from(folders)
        .where(and(eq(folders.userId, userId), ilike(folders.name, name)))
        .limit(1);
      if (existing.length) return res.status(200).json(existing[0]);

      const inserted = await db
        .insert(folders)
        .values({
          userId,
          name,
          color,
          sortOrder: Number.isInteger(body.sortOrder) ? body.sortOrder : 100,
        })
        .returning();
      return res.status(201).json(inserted[0]);
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (err: unknown) {
    console.error("[folders] Error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
}
