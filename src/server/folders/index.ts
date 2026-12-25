import type { VercelRequest, VercelResponse } from "@vercel/node";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "../../lib/db";
import { captures, folders } from "../../schema";
import { applyCors } from "../../lib/cors";
import { rateLimit, getClientIp } from "../../lib/rate-limit";
import {
  SCOPE_ERROR,
  captureScopeAllows,
  cleanName,
  findFolderByName,
  getCaptureAuth,
  listFolders,
} from "../captures/shared";

// Capture folders API (cookie or scoped API-token auth, like /api/captures).
//   GET    /api/folders            (with live capture counts)
//   POST   /api/folders { name, color?, sortOrder? }  (idempotent by name)
//   PATCH  /api/folders/:id { name?, color?, sortOrder? }
//   DELETE /api/folders/:id        (captures become unfiled, never deleted)

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const INT32_MIN = -2_147_483_648;
const INT32_MAX = 2_147_483_647;

function validSortOrder(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= INT32_MIN && (value as number) <= INT32_MAX;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (applyCors(req, res)) return;

  try {
    const ip = getClientIp(req.headers);
    if (!rateLimit(`folders-ip:${ip}`, { windowMs: 60_000, max: 300 }).allowed) {
      return res.status(429).json({ error: "Too many requests, please try again later" });
    }

    const authResult = await getCaptureAuth(req);
    if ("error" in authResult) return res.status(authResult.status).json({ error: authResult.error });
    const { userId, scope } = authResult.auth;

    const op = req.method === "GET" ? "folders-read" : "modify";
    if (!captureScopeAllows(scope, op)) return res.status(403).json({ error: SCOPE_ERROR });
    if (op === "modify" && !rateLimit(`folders-modify:${userId}`, { windowMs: 60_000, max: 120 }).allowed) {
      return res.status(429).json({ error: "Too many changes in a minute, please wait" });
    }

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
          const name = typeof body.name === "string" ? cleanName(body.name) : "";
          if (!name || name.length > 64) {
            return res.status(400).json({ error: "Folder name must be 1–64 characters" });
          }
          const clash = await findFolderByName(userId, name);
          if (clash && clash.id !== id) {
            return res.status(409).json({ error: `A folder named “${clash.name}” already exists` });
          }
          update.name = name;
        }
        if (body.color !== undefined) {
          if (typeof body.color !== "string" || !HEX_COLOR.test(body.color)) {
            return res.status(400).json({ error: "Color must be a valid hex color (e.g. #6366f1)" });
          }
          update.color = body.color;
        }
        if (body.sortOrder !== undefined) {
          if (!validSortOrder(body.sortOrder)) {
            return res.status(400).json({ error: "sortOrder must be a 32-bit integer" });
          }
          update.sortOrder = body.sortOrder;
        }
        const updated = await db
          .update(folders)
          .set(update)
          .where(and(eq(folders.id, id), eq(folders.userId, userId)))
          .returning();
        if (!updated.length) return res.status(404).json({ error: "Folder not found" });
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
      const name = typeof body.name === "string" ? cleanName(body.name) : "";
      if (!name || name.length > 64) {
        return res.status(400).json({ error: "Folder name must be 1–64 characters" });
      }
      const color = body.color === undefined ? "#6366f1" : body.color;
      if (typeof color !== "string" || !HEX_COLOR.test(color)) {
        return res.status(400).json({ error: "Color must be a valid hex color (e.g. #6366f1)" });
      }
      if (body.sortOrder !== undefined && !validSortOrder(body.sortOrder)) {
        return res.status(400).json({ error: "sortOrder must be a 32-bit integer" });
      }

      await listFolders(userId); // ensure starter folders exist first
      const existing = await findFolderByName(userId, name);
      if (existing) return res.status(200).json(existing);

      const inserted = await db
        .insert(folders)
        .values({
          userId,
          name,
          color,
          sortOrder: validSortOrder(body.sortOrder) ? body.sortOrder : 100,
        })
        .onConflictDoNothing()
        .returning();
      if (inserted.length) return res.status(201).json(inserted[0]);
      const raced = await findFolderByName(userId, name);
      if (raced) return res.status(200).json(raced);
      return res.status(500).json({ error: "Could not create folder" });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (err: unknown) {
    console.error("[folders] Error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
}
