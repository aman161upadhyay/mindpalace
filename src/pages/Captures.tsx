import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import {
  BookOpen,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Folder as FolderIcon,
  FolderPlus,
  Highlighter,
  List,
  Mic,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Tag as TagIcon,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { parseTagIds, type Capture, type Folder, type Tag } from "@/types";

// Audio recordings: text transcriptions of everything the owner dictated
// (or typed) to an assistant, organised in folders — Diary (chronological,
// with a calendar view), Ideas, Insights, Power, People, Facts, Good
// Quotes — plus a folder view per tag. This is deliberately separate from
// Highlights: highlights come from the Chrome extension while reading;
// recordings come from speaking to Muse / the MCP server. The two meet
// only in the account, tags, and the AI Brain Pack export.
// Text only — no audio files are stored.

const KINDS = ["diary", "idea", "insight", "fact", "quote", "note", "task", "person", "thought"];

const SOURCE_LABELS: Record<string, string> = {
  "muse-audio": "audio transcription",
  "muse-text": "typed to Muse",
  mcp: "via MCP",
  manual: "manual entry",
  claude: "via Claude",
  codex: "via Codex",
  api: "via API",
};

class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError((data as { error?: string }).error || `Request failed (${res.status})`, res.status);
  }
  return data as T;
}

const PAGE_SIZE = 200;

/** Local calendar day key, yyyy-mm-dd. */
function dayKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function dayHeading(key: string): string {
  const today = dayKey(new Date());
  const yDate = new Date();
  yDate.setDate(yDate.getDate() - 1);
  const yesterday = dayKey(yDate);
  if (key === today) return "Today";
  if (key === yesterday) return "Yesterday";
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export default function Captures() {
  const [, navigate] = useLocation();
  const [folders, setFolders] = useState<Folder[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [allCaptures, setAllCaptures] = useState<Capture[]>([]);
  const [totalMatches, setTotalMatches] = useState<number | null>(null);
  const [meta, setMeta] = useState<{ total: number; unfiled: number; tagCounts: Record<string, number> } | null>(null);
  const [calendarDays, setCalendarDays] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const requestSeq = useRef(0);
  const [selectedFolder, setSelectedFolder] = useState<number | "all" | "none">("all");
  const [selectedTagId, setSelectedTagId] = useState<number | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [showTrash, setShowTrash] = useState(false);
  const [view, setView] = useState<"list" | "calendar">("list");
  // null = auto (Diary reads chronologically, everything else newest first)
  const [sortOverride, setSortOverride] = useState<"chronological" | "newest" | null>(null);
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const [newFolderName, setNewFolderName] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [kind, setKind] = useState("diary");
  const [formFolderId, setFormFolderId] = useState<string>("");
  const [formTags, setFormTags] = useState("");
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editBody, setEditBody] = useState("");
  const [editFolderId, setEditFolderId] = useState<string>("");
  const [editTags, setEditTags] = useState("");
  const [editUnknownTagIds, setEditUnknownTagIds] = useState<number[]>([]);

  const selectedFolderName =
    typeof selectedFolder === "number" ? folders.find((f) => f.id === selectedFolder)?.name : undefined;
  const isDiary = selectedFolderName?.toLowerCase() === "diary";
  const sortMode = sortOverride ?? (isDiary ? "chronological" : "newest");

  const loadMeta = useCallback(async () => {
    const [folderResult, tagResult, metaResult] = await Promise.allSettled([
      api<Folder[]>("/api/folders"),
      api<Tag[]>("/api/tags"),
      api<{ total: number; unfiled: number; tagCounts: Record<string, number> }>("/api/captures?action=meta"),
    ]);
    if (folderResult.status === "fulfilled") setFolders(folderResult.value);
    if (tagResult.status === "fulfilled") setTags(tagResult.value);
    if (metaResult.status === "fulfilled") setMeta(metaResult.value);
    const failure = [folderResult, tagResult, metaResult].find((r) => r.status === "rejected");
    if (failure && failure.status === "rejected") throw failure.reason;
  }, []);

  const buildListParams = useCallback(
    (offset: number) => {
      const params = new URLSearchParams({
        limit: String(PAGE_SIZE),
        offset: String(offset),
        order: sortMode === "chronological" ? "asc" : "desc",
      });
      if (showTrash) params.set("action", "trash");
      if (search.trim()) params.set("q", search.trim());
      if (selectedFolder === "none") params.set("folderId", "none");
      else if (typeof selectedFolder === "number") params.set("folderId", String(selectedFolder));
      if (selectedTagId) params.set("tagId", String(selectedTagId));
      if (selectedDate) {
        params.set("day", selectedDate);
        params.set("tzOffset", String(new Date().getTimezoneOffset()));
      }
      return params;
    },
    [search, showTrash, selectedFolder, selectedTagId, selectedDate, sortMode]
  );

  const loadCaptures = useCallback(async () => {
    const seq = ++requestSeq.current;
    try {
      const res = await fetch(`/api/captures?${buildListParams(0).toString()}`, { credentials: "include" });
      const data = await res.json().catch(() => ({}));
      if (seq !== requestSeq.current) return; // a newer request superseded this one
      if (!res.ok) throw new ApiError(data.error || `Request failed (${res.status})`, res.status);
      setAllCaptures(data as Capture[]);
      const total = Number(res.headers.get("X-Total-Count"));
      setTotalMatches(Number.isFinite(total) ? total : (data as Capture[]).length);
      setLoadError(null);
    } catch (e) {
      if (seq !== requestSeq.current) return;
      if (e instanceof ApiError && e.status === 401) {
        navigate("/login");
        return;
      }
      setLoadError(e instanceof Error ? e.message : "Could not load recordings");
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, [buildListParams, navigate]);

  const loadMore = useCallback(async () => {
    const seq = requestSeq.current;
    setLoadingMore(true);
    try {
      const res = await fetch(`/api/captures?${buildListParams(allCaptures.length).toString()}`, {
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (seq !== requestSeq.current) return;
      if (!res.ok) throw new ApiError(data.error || `Request failed (${res.status})`, res.status);
      setAllCaptures((prev) => [...prev, ...(data as Capture[])]);
      const total = Number(res.headers.get("X-Total-Count"));
      if (Number.isFinite(total)) setTotalMatches(total);
    } catch (e) {
      if (seq === requestSeq.current) {
        toast.error(e instanceof Error ? e.message : "Could not load more recordings");
      }
    } finally {
      setLoadingMore(false);
    }
  }, [allCaptures.length, buildListParams]);

  useEffect(() => {
    loadMeta().catch((e) => {
      if (e instanceof ApiError && e.status === 401) navigate("/login");
      else setLoadError(e instanceof Error ? e.message : "Could not load folders");
    });
  }, [loadMeta, navigate]);

  useEffect(() => {
    const t = setTimeout(loadCaptures, search ? 300 : 0);
    return () => clearTimeout(t);
  }, [loadCaptures, search]);

  // Calendar counts come from the server for the visible month, so they
  // stay correct no matter how many entries exist.
  useEffect(() => {
    if (view !== "calendar" || showTrash) return;
    const month = `${calendarMonth.getFullYear()}-${String(calendarMonth.getMonth() + 1).padStart(2, "0")}`;
    const params = new URLSearchParams({
      action: "calendar",
      month,
      tzOffset: String(new Date().getTimezoneOffset()),
    });
    if (search.trim()) params.set("q", search.trim());
    if (selectedFolder === "none") params.set("folderId", "none");
    else if (typeof selectedFolder === "number") params.set("folderId", String(selectedFolder));
    if (selectedTagId) params.set("tagId", String(selectedTagId));
    let cancelled = false;
    api<{ days: Record<string, number> }>(`/api/captures?${params.toString()}`)
      .then((data) => {
        if (!cancelled) setCalendarDays(data.days);
      })
      .catch(() => {
        if (!cancelled) setCalendarDays({});
      });
    return () => {
      cancelled = true;
    };
  }, [view, showTrash, calendarMonth, search, selectedFolder, selectedTagId]);

  // A form folder that was deleted must not keep failing every save.
  useEffect(() => {
    if (formFolderId && !folders.some((f) => String(f.id) === formFolderId)) setFormFolderId("");
    if (editFolderId && !folders.some((f) => String(f.id) === editFolderId)) setEditFolderId("");
  }, [folders, formFolderId, editFolderId]);

  const tagById = useMemo(() => new Map(tags.map((t) => [t.id, t])), [tags]);
  const totalCount = meta?.total ?? folders.reduce((sum, f) => sum + (f.captureCount ?? 0), 0);

  // Tag folders: every tag the owner has given an entry becomes a folder
  // view containing those entries (an entry can live in its folder and in
  // several tag folders at once, so these are views, not copies). Counts
  // are global, from /api/captures?action=meta.
  const tagCounts = useMemo(() => {
    const counts = new Map<number, number>();
    for (const [id, n] of Object.entries(meta?.tagCounts ?? {})) counts.set(Number(id), n);
    return counts;
  }, [meta]);
  const tagFolders = useMemo(
    () =>
      tags
        .filter((t) => (tagCounts.get(t.id) ?? 0) > 0)
        .sort((a, b) => (tagCounts.get(b.id) ?? 0) - (tagCounts.get(a.id) ?? 0)),
    [tags, tagCounts]
  );

  const visible = allCaptures;
  const hasMore = totalMatches !== null && allCaptures.length < totalMatches;

  const groupedByDay = useMemo(() => {
    const groups: { key: string; items: Capture[] }[] = [];
    for (const capture of visible) {
      const key = dayKey(new Date(capture.createdAt));
      const last = groups[groups.length - 1];
      if (last && last.key === key) last.items.push(capture);
      else groups.push({ key, items: [capture] });
    }
    return groups;
  }, [visible]);

  const calendarCounts = useMemo(
    () => new Map(Object.entries(calendarDays)),
    [calendarDays]
  );

  function selectFolder(folder: number | "all" | "none") {
    setSelectedFolder(folder);
    setShowTrash(false);
    setSortOverride(null);
  }

  function toggleTrash() {
    // Trash is its own view: folder/tag/date/search filters do not apply,
    // so an "empty" trash never hides trashed entries behind stale filters.
    setShowTrash((v) => !v);
    setSelectedFolder("all");
    setSelectedTagId(null);
    setSelectedDate(null);
    setSearch("");
    setView("list");
  }

  async function handleCreateFolder() {
    const name = newFolderName.trim();
    if (!name) return;
    try {
      await api("/api/folders", { method: "POST", body: JSON.stringify({ name }) });
      setNewFolderName("");
      await loadMeta();
      toast.success(`Folder “${name}” ready`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not create folder");
    }
  }

  async function handleDeleteFolder(folder: Folder) {
    if (!window.confirm(`Delete folder “${folder.name}”? Its recordings become unfiled, not deleted.`)) return;
    try {
      await api(`/api/folders/${folder.id}`, { method: "DELETE" });
      if (selectedFolder === folder.id) setSelectedFolder("all");
      await Promise.all([loadMeta(), loadCaptures()]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not delete folder");
    }
  }

  async function handleCreateCapture() {
    if (!body.trim()) {
      toast.error("Write or dictate something first");
      return;
    }
    setSaving(true);
    try {
      const saved = await api<Capture>("/api/captures", {
        method: "POST",
        body: JSON.stringify({
          title: title.trim() || undefined,
          body: body.trim(),
          kind,
          source: "manual",
          folderId: formFolderId ? Number(formFolderId) : undefined,
          tags: formTags.split(",").map((t) => t.trim()).filter(Boolean),
        }),
      });
      setTitle("");
      setBody("");
      setFormTags("");
      setSearch("");
      setSelectedTagId(null);
      setSelectedDate(null);
      setShowTrash(false);
      setSelectedFolder(saved.folderId ?? "none");
      await loadMeta();
      toast.success("Saved to Mind Palace");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save recording");
    } finally {
      setSaving(false);
    }
  }

  function startEdit(capture: Capture) {
    setEditingId(capture.id);
    setEditTitle(capture.title);
    setEditBody(capture.body);
    setEditFolderId(capture.folderId ? String(capture.folderId) : "");
    const ids = parseTagIds(capture.tagIds);
    setEditUnknownTagIds(ids.filter((id) => !tagById.has(id)));
    setEditTags(ids.map((id) => tagById.get(id)?.name).filter(Boolean).join(", "));
  }

  async function handleSaveEdit(id: number) {
    try {
      await api(`/api/captures/${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          title: editTitle,
          body: editBody,
          folderId: editFolderId ? Number(editFolderId) : null,
          tags: editTags.split(",").map((t) => t.trim()).filter(Boolean),
          tagIds: editUnknownTagIds,
        }),
      });
      setEditingId(null);
      await Promise.all([loadMeta(), loadCaptures()]);
      toast.success("Recording updated");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update recording");
    }
  }

  async function handleDelete(capture: Capture) {
    try {
      await api(`/api/captures/${capture.id}`, { method: "DELETE" });
      await Promise.all([loadMeta(), loadCaptures()]);
      toast.success("Moved to Trash");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not delete recording");
    }
  }

  async function handleRestore(capture: Capture) {
    try {
      await api(`/api/captures/${capture.id}?action=restore`, { method: "PATCH" });
      await Promise.all([loadMeta(), loadCaptures()]);
      toast.success("Restored");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not restore recording");
    }
  }

  async function handlePurge(capture: Capture) {
    if (!window.confirm("Delete this recording forever?")) return;
    try {
      await api(`/api/captures/${capture.id}?action=purge`, { method: "DELETE" });
      await loadCaptures();
      toast.success("Deleted forever");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not delete recording");
    }
  }

  const calendarCells = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay(); // Sunday = 0
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: ({ key: string; day: number } | null)[] = [];
    for (let i = 0; i < firstWeekday; i++) cells.push(null);
    for (let day = 1; day <= daysInMonth; day++) {
      cells.push({ key: dayKey(new Date(year, month, day)), day });
    }
    return cells;
  }, [calendarMonth]);

  const libraryToggle = (
    <div className="flex rounded-full border border-border bg-secondary/50 p-1 text-sm">
      <button
        onClick={() => navigate("/mind-palace")}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-muted-foreground hover:text-foreground transition-colors"
      >
        <BookOpen className="w-3.5 h-3.5" /> Highlights
      </button>
      <button
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-primary text-primary-foreground font-medium"
        aria-current="page"
      >
        <Mic className="w-3.5 h-3.5" /> Audio recordings
      </button>
    </div>
  );

  return (
    <div className="min-h-screen bg-background flex">
      {/* Sidebar: folders + tag folders */}
      <aside className="hidden md:flex w-64 shrink-0 border-r border-border bg-sidebar flex-col h-screen sticky top-0">
        <div className="p-4 border-b border-border">
          <div className="flex items-center gap-2 cursor-pointer group" onClick={() => navigate("/")}>
            <div className="w-7 h-7 rounded-md bg-primary flex items-center justify-center group-hover:scale-105 transition-transform">
              <Highlighter className="w-3.5 h-3.5 text-primary-foreground" />
            </div>
            <span className="font-semibold text-sm tracking-tight group-hover:text-primary transition-colors">Mind Palace</span>
          </div>
        </div>

        <nav className="p-3 space-y-1">
          <button
            onClick={() => navigate("/mind-palace")}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm hover:bg-sidebar-accent transition-colors text-sidebar-foreground"
          >
            <BookOpen className="w-4 h-4" /> Highlights
          </button>
          <button
            onClick={() => { selectFolder("all"); setSelectedTagId(null); setSelectedDate(null); }}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors ${
              selectedFolder === "all" && !selectedTagId && !showTrash
                ? "bg-primary/10 text-primary"
                : "hover:bg-sidebar-accent text-sidebar-foreground"
            }`}
          >
            <Mic className="w-4 h-4" /> Audio recordings
            <span className="ml-auto text-xs text-muted-foreground">{totalCount}</span>
          </button>
        </nav>

        <div className="px-3 py-2 flex-1 overflow-y-auto">
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider px-3 mb-2">Folders</p>
          <div className="space-y-0.5">
            {folders.map((folder) => (
              <div
                key={folder.id}
                role="button"
                tabIndex={0}
                aria-pressed={selectedFolder === folder.id && !showTrash}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    selectFolder(folder.id);
                  }
                }}
                className={`group flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm cursor-pointer transition-colors ${
                  selectedFolder === folder.id && !showTrash
                    ? "bg-primary/10 text-primary"
                    : "hover:bg-sidebar-accent text-sidebar-foreground"
                }`}
                onClick={() => selectFolder(folder.id)}
              >
                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: folder.color }} />
                <span className="flex-1 truncate">{folder.name}</span>
                <span className="text-xs text-muted-foreground">{folder.captureCount ?? 0}</span>
                <button
                  className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 text-muted-foreground hover:text-destructive transition-all"
                  aria-label={`Delete folder ${folder.name}`}
                  onClick={(e) => { e.stopPropagation(); handleDeleteFolder(folder); }}
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
            <button
              onClick={() => selectFolder("none")}
              className={`w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm transition-colors ${
                selectedFolder === "none" && !showTrash
                  ? "bg-primary/10 text-primary"
                  : "hover:bg-sidebar-accent text-sidebar-foreground"
              }`}
            >
              <FolderIcon className="w-3.5 h-3.5" /> Unfiled
              <span className="ml-auto text-xs text-muted-foreground">{meta?.unfiled ?? 0}</span>
            </button>
          </div>

          <div className="flex gap-1.5 mt-3 px-1">
            <Input
              maxLength={64}
              placeholder="New folder"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") handleCreateFolder(); }}
              className="h-8 text-xs bg-secondary/50"
            />
            <Button size="sm" variant="outline" onClick={handleCreateFolder} aria-label="Create folder">
              <FolderPlus className="w-3.5 h-3.5" />
            </Button>
          </div>

          {tagFolders.length > 0 && (
            <div className="mt-5">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider px-3 mb-2">
                Tag folders
              </p>
              <div className="space-y-0.5">
                {tagFolders.map((tag) => (
                  <button
                    key={tag.id}
                    onClick={() => {
                      setSelectedTagId(selectedTagId === tag.id ? null : tag.id);
                      setShowTrash(false);
                    }}
                    className={`w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm transition-colors ${
                      selectedTagId === tag.id
                        ? "bg-primary/10 text-primary"
                        : "hover:bg-sidebar-accent text-sidebar-foreground"
                    }`}
                  >
                    <TagIcon className="w-3.5 h-3.5 shrink-0" style={{ color: tag.color }} />
                    <span className="flex-1 truncate text-left">{tag.name}</span>
                    <span className="text-xs text-muted-foreground">{tagCounts.get(tag.id) ?? 0}</span>
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-muted-foreground px-3 mt-2 leading-relaxed">
                Every tag you give an entry creates a folder here with those entries inside.
              </p>
            </div>
          )}
        </div>

        <div className="p-3 border-t border-border space-y-1">
          <button
            onClick={toggleTrash}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors ${
              showTrash ? "bg-primary/10 text-primary" : "hover:bg-sidebar-accent text-sidebar-foreground"
            }`}
          >
            <Trash2 className="w-4 h-4" /> Trash
          </button>
          <button
            onClick={() => navigate("/settings")}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm hover:bg-sidebar-accent transition-colors text-sidebar-foreground"
          >
            <Settings className="w-4 h-4" /> Settings
          </button>
        </div>
      </aside>

      {/* Main */}
      <main className="flex-1 min-w-0">
        <header className="sticky top-0 z-10 bg-background/80 backdrop-blur-xl border-b border-border px-6 py-4">
          <div className="flex flex-wrap items-center gap-3 max-w-3xl mx-auto">
            <div className="flex-1 min-w-48">
              <h1 className="font-semibold tracking-tight flex items-center gap-2">
                <Mic className="w-5 h-5 text-primary" />
                {showTrash ? "Audio recordings Trash" : "Audio recordings"}
              </h1>
              <p className="text-xs text-muted-foreground">
                Text transcriptions of everything you sent Muse — separate from your extension highlights.
              </p>
            </div>
            {libraryToggle}
          </div>

          <div className="relative max-w-3xl mx-auto mt-3">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search your transcriptions…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 bg-secondary/50 border-border focus:border-primary/50"
            />
          </div>

          {/* View + sort controls */}
          <div className="max-w-3xl mx-auto mt-3 flex flex-wrap items-center gap-2 text-xs">
            <div className="flex rounded-full border border-border bg-secondary/50 p-0.5">
              <button
                aria-pressed={view === "list"}
                onClick={() => setView("list")}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-full ${view === "list" ? "bg-primary text-primary-foreground font-medium" : "text-muted-foreground"}`}
              >
                <List className="w-3 h-3" /> List
              </button>
              <button
                aria-pressed={view === "calendar"}
                onClick={() => setView("calendar")}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-full ${view === "calendar" ? "bg-primary text-primary-foreground font-medium" : "text-muted-foreground"}`}
              >
                <CalendarDays className="w-3 h-3" /> Calendar
              </button>
            </div>
            <label className="flex items-center gap-1.5 text-muted-foreground">
              Order
              <select
                value={sortMode}
                onChange={(e) => setSortOverride(e.target.value as "chronological" | "newest")}
                className="h-7 rounded-lg border border-border bg-secondary/50 px-2 text-xs text-foreground"
              >
                <option value="chronological">Chronological (oldest first)</option>
                <option value="newest">Newest first</option>
              </select>
            </label>
            {selectedDate && (
              <button
                onClick={() => setSelectedDate(null)}
                className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary/10 text-primary border border-primary/30"
              >
                {dayHeading(selectedDate)} <X className="w-3 h-3" />
              </button>
            )}
            {selectedTagId && tagById.get(selectedTagId) && (
              <button
                onClick={() => setSelectedTagId(null)}
                className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary/10 text-primary border border-primary/30"
              >
                Tag folder: {tagById.get(selectedTagId)!.name} <X className="w-3 h-3" />
              </button>
            )}
            <span className="text-muted-foreground ml-auto">
              {totalMatches ?? visible.length} {(totalMatches ?? visible.length) === 1 ? "entry" : "entries"}
              {selectedFolderName ? ` in ${selectedFolderName}` : ""}
            </span>
          </div>

          {/* Mobile folder picker */}
          <div className="md:hidden max-w-3xl mx-auto mt-3 flex gap-1.5 overflow-x-auto pb-1">
            <button
              onClick={() => { selectFolder("all"); setSelectedTagId(null); }}
              className={`px-3 py-1 rounded-full text-xs border shrink-0 ${selectedFolder === "all" && !showTrash ? "bg-primary/10 text-primary border-primary/40" : "border-border"}`}
            >
              All
            </button>
            {folders.map((folder) => (
              <button
                key={folder.id}
                onClick={() => selectFolder(folder.id)}
                className={`px-3 py-1 rounded-full text-xs border shrink-0 ${selectedFolder === folder.id && !showTrash ? "bg-primary/10 text-primary border-primary/40" : "border-border"}`}
              >
                {folder.name}
              </button>
            ))}
            {tagFolders.map((tag) => (
              <button
                key={`tag-${tag.id}`}
                onClick={() => { setSelectedTagId(selectedTagId === tag.id ? null : tag.id); setShowTrash(false); }}
                className={`px-3 py-1 rounded-full text-xs border shrink-0 ${selectedTagId === tag.id ? "bg-primary/10 text-primary border-primary/40" : "border-border"}`}
              >
                #{tag.name}
              </button>
            ))}
            <button
              onClick={() => selectFolder("none")}
              className={`px-3 py-1 rounded-full text-xs border shrink-0 ${selectedFolder === "none" && !showTrash ? "bg-primary/10 text-primary border-primary/40" : "border-border"}`}
            >
              Unfiled
            </button>
            <button
              onClick={toggleTrash}
              className={`px-3 py-1 rounded-full text-xs border shrink-0 ${showTrash ? "bg-primary/10 text-primary border-primary/40" : "border-border"}`}
            >
              Trash
            </button>
            <button
              onClick={() => navigate("/settings")}
              className="px-3 py-1 rounded-full text-xs border shrink-0 border-border"
            >
              Settings
            </button>
          </div>
        </header>

        <div className="px-6 py-6">
          <div className="max-w-3xl mx-auto flex flex-col gap-4">
            {view === "calendar" && !showTrash && (
              <section className="p-5 rounded-3xl border border-border bg-card">
                <div className="flex items-center gap-2 mb-4">
                  <button
                    className="p-1.5 rounded-lg hover:bg-accent text-muted-foreground"
                    aria-label="Previous month"
                    onClick={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1))}
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <h2 className="font-medium flex-1 text-center">
                    {calendarMonth.toLocaleDateString(undefined, { month: "long", year: "numeric" })}
                  </h2>
                  <button
                    className="text-xs text-muted-foreground hover:text-foreground px-2"
                    onClick={() => {
                      const now = new Date();
                      setCalendarMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                      setSelectedDate(dayKey(now));
                    }}
                  >
                    Today
                  </button>
                  <button
                    className="p-1.5 rounded-lg hover:bg-accent text-muted-foreground"
                    aria-label="Next month"
                    onClick={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1))}
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-muted-foreground uppercase tracking-wider mb-1">
                  {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                    <div key={d} className="py-1">{d}</div>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-1">
                  {calendarCells.map((cell, i) => {
                    if (!cell) return <div key={`empty-${i}`} />;
                    const count = calendarCounts.get(cell.key) ?? 0;
                    const isToday = cell.key === dayKey(new Date());
                    const isSelected = cell.key === selectedDate;
                    return (
                      <button
                        key={cell.key}
                        onClick={() => setSelectedDate(isSelected ? null : cell.key)}
                        className={`relative aspect-square rounded-xl text-sm flex flex-col items-center justify-center transition-colors ${
                          isSelected
                            ? "bg-primary text-primary-foreground font-medium"
                            : count > 0
                              ? "bg-primary/10 text-primary hover:bg-primary/20"
                              : "text-muted-foreground hover:bg-accent"
                        } ${isToday && !isSelected ? "ring-1 ring-primary/50" : ""}`}
                        aria-label={`${dayHeading(cell.key)}: ${count} entries`}
                      >
                        {cell.day}
                        {count > 0 && (
                          <span className={`text-[10px] leading-none ${isSelected ? "" : "text-primary/80"}`}>
                            {count} {count === 1 ? "entry" : "entries"}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs text-muted-foreground mt-3">
                  {selectedDate
                    ? `Showing ${dayHeading(selectedDate)} — tap the day again to see everything.`
                    : "Tap a day to see that day's transcriptions."}
                </p>
              </section>
            )}

            {!showTrash && (
              <section className="p-5 rounded-3xl border border-border bg-card">
                <p className="text-sm font-medium mb-1">Add a transcription</p>
                <p className="text-xs text-muted-foreground mb-4">
                  Or dictate to Muse and say: <em>“Add this to Mind Palace, Diary, tag Chile.”</em>{" "}
                  Assistants save through the API with a token from Settings. Text only — no audio is stored.
                </p>
                <Input
                  maxLength={512}
                  placeholder="Title (optional — derived from the first line)"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="mb-2 bg-secondary/50"
                />
                <Textarea
                  maxLength={100000}
                  placeholder="Today I did the glacier navigation trip in Chile and it looks amazing…"
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  rows={4}
                  className="mb-3 bg-secondary/50"
                />
                <div className="flex flex-wrap gap-2">
                  <select
                    value={formFolderId}
                    onChange={(e) => setFormFolderId(e.target.value)}
                    className="h-9 rounded-lg border border-border bg-secondary/50 px-2 text-sm"
                    aria-label="Folder"
                  >
                    <option value="">Folder: auto</option>
                    {folders.map((f) => (
                      <option key={f.id} value={f.id}>{f.name}</option>
                    ))}
                  </select>
                  <select
                    value={kind}
                    onChange={(e) => setKind(e.target.value)}
                    className="h-9 rounded-lg border border-border bg-secondary/50 px-2 text-sm capitalize"
                    aria-label="Kind"
                  >
                    {KINDS.map((k) => (
                      <option key={k} value={k}>{k}</option>
                    ))}
                  </select>
                  <Input
                    placeholder="Tags, comma separated (each becomes a tag folder)"
                    value={formTags}
                    onChange={(e) => setFormTags(e.target.value)}
                    className="h-9 flex-1 min-w-40 bg-secondary/50"
                  />
                  <Button onClick={handleCreateCapture} disabled={saving}>
                    <Plus className="w-4 h-4 mr-1.5" /> {saving ? "Saving…" : "Save transcription"}
                  </Button>
                </div>
              </section>
            )}

            {loading ? (
              <p className="text-sm text-muted-foreground py-8 text-center">Loading recordings…</p>
            ) : loadError ? (
              <div className="py-8 text-center space-y-3">
                <p className="text-sm text-muted-foreground">
                  Could not load your recordings: {loadError}
                </p>
                <Button size="sm" variant="outline" onClick={() => { setLoading(true); loadMeta().catch(() => {}); loadCaptures(); }}>
                  Try again
                </Button>
              </div>
            ) : visible.length === 0 ? (
              <p className="text-sm text-muted-foreground py-8 text-center">
                {showTrash
                  ? "Trash is empty."
                  : search.trim()
                    ? `No transcriptions match “${search.trim()}”.`
                    : selectedDate
                      ? `No transcriptions on ${dayHeading(selectedDate)}.`
                      : "No recordings here yet. Dictate one to Muse, or add it above."}
              </p>
            ) : (
              groupedByDay.map((group) => (
                <section key={group.key} className="flex flex-col gap-4">
                  <h2 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mt-2">
                    {dayHeading(group.key)}
                  </h2>
                  {group.items.map((capture) => (
                    <article key={capture.id} className="p-5 rounded-3xl border border-border bg-card">
                      {editingId === capture.id ? (
                        <div className="flex flex-col gap-2">
                          <Input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} className="bg-secondary/50" />
                          <Textarea value={editBody} onChange={(e) => setEditBody(e.target.value)} rows={5} className="bg-secondary/50" />
                          <div className="flex flex-wrap gap-2">
                            <select
                              value={editFolderId}
                              onChange={(e) => setEditFolderId(e.target.value)}
                              className="h-9 rounded-lg border border-border bg-secondary/50 px-2 text-sm"
                              aria-label="Folder"
                            >
                              <option value="">Unfiled</option>
                              {folders.map((f) => (
                                <option key={f.id} value={f.id}>{f.name}</option>
                              ))}
                            </select>
                            <Input
                              placeholder="Tags, comma separated"
                              value={editTags}
                              onChange={(e) => setEditTags(e.target.value)}
                              className="h-9 flex-1 min-w-40 bg-secondary/50"
                            />
                            <Button size="sm" onClick={() => handleSaveEdit(capture.id)}>Save</Button>
                            <Button size="sm" variant="outline" onClick={() => setEditingId(null)}>Cancel</Button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-start gap-3">
                            <h3 className="font-medium flex-1 min-w-0 break-words">{capture.title || "Untitled transcription"}</h3>
                            {!showTrash && (
                              <>
                                <button
                                  className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent"
                                  onClick={() => startEdit(capture)}
                                  aria-label="Edit transcription"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                                  onClick={() => handleDelete(capture)}
                                  aria-label="Move transcription to Trash"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                          <p className="text-[15px] leading-relaxed whitespace-pre-wrap break-words mt-2 text-foreground/90">{capture.body}</p>
                          <div className="flex flex-wrap items-center gap-1.5 mt-4">
                            {parseTagIds(capture.tagIds).map((id) => {
                              const tag = tagById.get(id);
                              if (!tag) return null;
                              return (
                                <button
                                  key={id}
                                  onClick={() => setSelectedTagId(selectedTagId === id ? null : id)}
                                  className="px-2.5 py-0.5 rounded-full text-xs font-medium border"
                                  style={{ backgroundColor: tag.color + "22", color: tag.color, borderColor: tag.color + "44" }}
                                  title={`Open tag folder: ${tag.name}`}
                                >
                                  {tag.name}
                                </button>
                              );
                            })}
                          </div>
                          <p className="text-xs text-muted-foreground/70 font-mono uppercase tracking-wider mt-3">
                            {capture.folderName || "Unfiled"} · {capture.kind} ·{" "}
                            {SOURCE_LABELS[capture.source] || capture.source} ·{" "}
                            {new Date(capture.createdAt).toLocaleString(undefined, {
                              day: "numeric",
                              month: "short",
                              hour: "numeric",
                              minute: "2-digit",
                            })}
                          </p>
                          {showTrash && (
                            <div className="flex gap-2 mt-4">
                              <Button size="sm" variant="outline" onClick={() => handleRestore(capture)}>
                                <RotateCcw className="w-3.5 h-3.5 mr-1.5" /> Restore
                              </Button>
                              <Button size="sm" variant="destructive" onClick={() => handlePurge(capture)}>
                                Delete forever
                              </Button>
                            </div>
                          )}
                        </>
                      )}
                    </article>
                  ))}
                </section>
              ))
            )}
            {hasMore && !loading && !loadError && (
              <div className="text-center pt-2">
                <Button variant="outline" onClick={loadMore} disabled={loadingMore}>
                  {loadingMore
                    ? "Loading…"
                    : `Load more (${visible.length} of ${totalMatches} shown)`}
                </Button>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
