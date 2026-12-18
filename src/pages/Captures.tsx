import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import {
  BookOpen,
  Folder as FolderIcon,
  FolderPlus,
  Highlighter,
  Mic,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { parseTagIds, type Capture, type Folder, type Tag } from "@/types";

// Captures: the owner's own dictated/typed entries (diary, ideas, insights…),
// organised in folders with tags, separate from web highlights.
// Entries arrive via Muse / the MCP server (POST /api/captures with an API
// token) or manually from the form below. Text only — no audio is stored.

const KINDS = ["diary", "idea", "insight", "note", "task", "person", "thought"];

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  return data as T;
}

export default function Captures() {
  const [, navigate] = useLocation();
  const [folders, setFolders] = useState<Folder[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [captures, setCaptures] = useState<Capture[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedFolder, setSelectedFolder] = useState<number | "all" | "none">("all");
  const [selectedTagId, setSelectedTagId] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [showTrash, setShowTrash] = useState(false);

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

  const loadMeta = useCallback(async () => {
    const [folderData, tagData] = await Promise.all([
      api<Folder[]>("/api/folders"),
      api<Tag[]>("/api/tags"),
    ]);
    setFolders(folderData);
    setTags(tagData);
  }, []);

  const loadCaptures = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (showTrash) params.set("action", "trash");
      if (selectedFolder !== "all") params.set("folderId", String(selectedFolder));
      if (selectedTagId) params.set("tagId", String(selectedTagId));
      if (search.trim()) params.set("q", search.trim());
      const data = await api<Capture[]>(`/api/captures?${params.toString()}`);
      setCaptures(data);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load captures");
    } finally {
      setLoading(false);
    }
  }, [selectedFolder, selectedTagId, search, showTrash]);

  useEffect(() => {
    loadMeta().catch((e) => toast.error(e instanceof Error ? e.message : "Could not load folders"));
  }, [loadMeta]);

  useEffect(() => {
    const t = setTimeout(loadCaptures, search ? 300 : 0);
    return () => clearTimeout(t);
  }, [loadCaptures, search]);

  const tagById = useMemo(() => new Map(tags.map((t) => [t.id, t])), [tags]);
  const totalCount = folders.reduce((sum, f) => sum + (f.captureCount ?? 0), 0);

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
    if (!window.confirm(`Delete folder “${folder.name}”? Its captures become unfiled, not deleted.`)) return;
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
      await api("/api/captures", {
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
      await Promise.all([loadMeta(), loadCaptures()]);
      toast.success("Saved to Mind Palace");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save capture");
    } finally {
      setSaving(false);
    }
  }

  function startEdit(capture: Capture) {
    setEditingId(capture.id);
    setEditTitle(capture.title);
    setEditBody(capture.body);
    setEditFolderId(capture.folderId ? String(capture.folderId) : "");
    setEditTags(parseTagIds(capture.tagIds).map((id) => tagById.get(id)?.name).filter(Boolean).join(", "));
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
        }),
      });
      setEditingId(null);
      await Promise.all([loadMeta(), loadCaptures()]);
      toast.success("Capture updated");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update capture");
    }
  }

  async function handleDelete(capture: Capture) {
    try {
      await api(`/api/captures/${capture.id}`, { method: "DELETE" });
      await Promise.all([loadMeta(), loadCaptures()]);
      toast.success("Moved to Trash");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not delete capture");
    }
  }

  async function handleRestore(capture: Capture) {
    try {
      await api(`/api/captures/${capture.id}?action=restore`, { method: "PATCH" });
      await Promise.all([loadMeta(), loadCaptures()]);
      toast.success("Restored");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not restore capture");
    }
  }

  async function handlePurge(capture: Capture) {
    if (!window.confirm("Delete this capture forever?")) return;
    try {
      await api(`/api/captures/${capture.id}?action=purge`, { method: "DELETE" });
      await loadCaptures();
      toast.success("Deleted forever");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not delete capture");
    }
  }

  return (
    <div className="min-h-screen bg-background flex">
      {/* Sidebar: folders */}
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
            onClick={() => { setSelectedFolder("all"); setShowTrash(false); }}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors ${
              selectedFolder === "all" && !showTrash ? "bg-primary/10 text-primary" : "hover:bg-sidebar-accent text-sidebar-foreground"
            }`}
          >
            <Mic className="w-4 h-4" /> All Captures
            <span className="ml-auto text-xs text-muted-foreground">{totalCount}</span>
          </button>
        </nav>

        <div className="px-3 py-2 flex-1 overflow-y-auto">
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider px-3 mb-2">Folders</p>
          <div className="space-y-0.5">
            {folders.map((folder) => (
              <div
                key={folder.id}
                className={`group flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm cursor-pointer transition-colors ${
                  selectedFolder === folder.id && !showTrash ? "bg-primary/10 text-primary" : "hover:bg-sidebar-accent text-sidebar-foreground"
                }`}
                onClick={() => { setSelectedFolder(folder.id); setShowTrash(false); }}
              >
                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: folder.color }} />
                <span className="flex-1 truncate">{folder.name}</span>
                <span className="text-xs text-muted-foreground">{folder.captureCount ?? 0}</span>
                <button
                  className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive transition-all"
                  aria-label={`Delete folder ${folder.name}`}
                  onClick={(e) => { e.stopPropagation(); handleDeleteFolder(folder); }}
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
            <button
              onClick={() => { setSelectedFolder("none"); setShowTrash(false); }}
              className={`w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm transition-colors ${
                selectedFolder === "none" && !showTrash ? "bg-primary/10 text-primary" : "hover:bg-sidebar-accent text-sidebar-foreground"
              }`}
            >
              <FolderIcon className="w-3.5 h-3.5" /> Unfiled
            </button>
          </div>

          <div className="flex gap-1.5 mt-3 px-1">
            <Input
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

          {tags.length > 0 && (
            <div className="mt-5">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider px-3 mb-2">Tags</p>
              <div className="flex flex-wrap gap-1.5 px-1">
                {tags.map((tag) => (
                  <button
                    key={tag.id}
                    onClick={() => setSelectedTagId(selectedTagId === tag.id ? null : tag.id)}
                    className="px-2.5 py-0.5 rounded-full text-xs font-medium border transition-colors"
                    style={{
                      backgroundColor: tag.color + "22",
                      color: tag.color,
                      borderColor: selectedTagId === tag.id ? tag.color : tag.color + "44",
                    }}
                  >
                    {tag.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="p-3 border-t border-border space-y-1">
          <button
            onClick={() => setShowTrash((v) => !v)}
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
          <div className="flex items-center gap-3 max-w-3xl mx-auto">
            <Mic className="w-5 h-5 text-primary shrink-0" />
            <div className="flex-1 min-w-0">
              <h1 className="font-semibold tracking-tight">{showTrash ? "Captures Trash" : "Captures"}</h1>
              <p className="text-xs text-muted-foreground truncate">
                Diary, ideas and insights you dictate or type — separate from your web highlights.
              </p>
            </div>
            <Button variant="outline" size="sm" className="md:hidden" onClick={() => navigate("/mind-palace")}>
              Highlights
            </Button>
          </div>
          <div className="relative max-w-3xl mx-auto mt-3">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search your captures…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 bg-secondary/50 border-border focus:border-primary/50"
            />
          </div>
          {/* Mobile folder picker */}
          <div className="md:hidden max-w-3xl mx-auto mt-3 flex gap-1.5 overflow-x-auto pb-1">
            <button
              onClick={() => { setSelectedFolder("all"); setShowTrash(false); }}
              className={`px-3 py-1 rounded-full text-xs border shrink-0 ${selectedFolder === "all" && !showTrash ? "bg-primary/10 text-primary border-primary/40" : "border-border"}`}
            >
              All
            </button>
            {folders.map((folder) => (
              <button
                key={folder.id}
                onClick={() => { setSelectedFolder(folder.id); setShowTrash(false); }}
                className={`px-3 py-1 rounded-full text-xs border shrink-0 ${selectedFolder === folder.id && !showTrash ? "bg-primary/10 text-primary border-primary/40" : "border-border"}`}
              >
                {folder.name}
              </button>
            ))}
            <button
              onClick={() => setShowTrash((v) => !v)}
              className={`px-3 py-1 rounded-full text-xs border shrink-0 ${showTrash ? "bg-primary/10 text-primary border-primary/40" : "border-border"}`}
            >
              Trash
            </button>
          </div>
        </header>

        <div className="px-6 py-6">
          <div className="max-w-3xl mx-auto flex flex-col gap-4">
            {!showTrash && (
              <section className="p-5 rounded-3xl border border-border bg-card">
                <p className="text-sm font-medium mb-1">Add a capture</p>
                <p className="text-xs text-muted-foreground mb-4">
                  Or dictate to Muse and say: <em>“Add this to Mind Palace, Diary, tag Chile.”</em>{" "}
                  Assistants save through the API with a token from Settings. Text only — no audio is stored.
                </p>
                <Input
                  placeholder="Title (optional — derived from the first line)"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="mb-2 bg-secondary/50"
                />
                <Textarea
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
                    placeholder="Tags, comma separated"
                    value={formTags}
                    onChange={(e) => setFormTags(e.target.value)}
                    className="h-9 flex-1 min-w-40 bg-secondary/50"
                  />
                  <Button onClick={handleCreateCapture} disabled={saving}>
                    <Plus className="w-4 h-4 mr-1.5" /> {saving ? "Saving…" : "Save capture"}
                  </Button>
                </div>
              </section>
            )}

            {loading ? (
              <p className="text-sm text-muted-foreground py-8 text-center">Loading captures…</p>
            ) : captures.length === 0 ? (
              <p className="text-sm text-muted-foreground py-8 text-center">
                {showTrash ? "Trash is empty." : "No captures here yet. Dictate one to Muse, or add it above."}
              </p>
            ) : (
              captures.map((capture) => (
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
                        <h2 className="font-medium flex-1 min-w-0">{capture.title || "Untitled capture"}</h2>
                        {!showTrash && (
                          <>
                            <button
                              className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent"
                              onClick={() => startEdit(capture)}
                              aria-label="Edit capture"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                              onClick={() => handleDelete(capture)}
                              aria-label="Move capture to Trash"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                      <p className="text-[15px] leading-relaxed whitespace-pre-wrap mt-2 text-foreground/90">{capture.body}</p>
                      <div className="flex flex-wrap items-center gap-1.5 mt-4">
                        {parseTagIds(capture.tagIds).map((id) => {
                          const tag = tagById.get(id);
                          if (!tag) return null;
                          return (
                            <span
                              key={id}
                              className="px-2.5 py-0.5 rounded-full text-xs font-medium border"
                              style={{ backgroundColor: tag.color + "22", color: tag.color, borderColor: tag.color + "44" }}
                            >
                              {tag.name}
                            </span>
                          );
                        })}
                      </div>
                      <p className="text-xs text-muted-foreground/70 font-mono uppercase tracking-wider mt-3">
                        {capture.folderName || "Unfiled"} · {capture.kind} · {capture.source} ·{" "}
                        {new Date(capture.createdAt).toLocaleDateString()}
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
              ))
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
