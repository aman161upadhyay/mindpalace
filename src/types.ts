// Shared frontend types

export interface Highlight {
  id: number;
  userId: number;
  text: string;
  sourceUrl: string;
  pageTitle: string;
  domain: string;
  notes: string | null;
  tagIds: string; // JSON array string like "[1,2,3]"
  createdAt: Date;
  updatedAt: Date;
}

export interface Tag {
  id: number;
  userId: number;
  name: string;
  color: string;
  createdAt: Date;
}

export interface ApiToken {
  id: number;
  userId: number;
  token: string;
  label: string | null;
  createdAt: Date;
}

export interface Folder {
  id: number;
  userId: number;
  name: string;
  color: string;
  sortOrder: number;
  captureCount?: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface Capture {
  id: number;
  userId: number;
  folderId: number | null;
  folderName?: string | null;
  title: string;
  body: string;
  kind: string;
  source: string;
  tagIds: string; // JSON array string like "[1,2,3]"
  createdAt: Date;
  updatedAt: Date;
  deletedAt?: Date | null;
}

// Helper to parse tagIds
export function parseTagIds(tagIds: string): number[] {
  try {
    const parsed = JSON.parse(tagIds);
    return Array.isArray(parsed) ? parsed.filter((n) => Number.isInteger(n)) : [];
  } catch {
    return [];
  }
}
