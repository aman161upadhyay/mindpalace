// Pure helpers for export formats (no database access), so they can be tested in isolation.

export interface ExportHighlight {
  id: number;
  text: string;
  sourceUrl: string;
  pageTitle: string;
  domain: string;
  notes: string | null;
  tags: string[];
  topics: string[];
  createdAt: Date | string;
}

export interface ExportFile {
  filename: string;
  content: string;
}

/** A capture (dictated/typed entry) as exported in the AI Brain Pack. */
export interface ExportCapture {
  id: number;
  title: string;
  body: string;
  folder: string;
  kind: string;
  source: string;
  tags: string[];
  createdAt: Date | string;
}

const RESERVED_WINDOWS_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/** A filename that is valid on Windows, macOS and Linux and unique (case-insensitively) within `used`. */
export function safeFilename(name: string, used: Set<string>, ext = ".md", maxLength = 80): string {
  let base = String(name ?? "").normalize("NFC")
    // eslint-disable-next-line no-control-regex -- control characters are exactly what must be removed
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/g, "");
  if (base.length > maxLength) base = base.slice(0, maxLength).replace(/[. ]+$/g, "");
  if (!base) base = "Untitled";
  if (RESERVED_WINDOWS_NAMES.test(base)) base = `_${base}`;
  let candidate = base;
  for (let n = 2; used.has((candidate + ext).toLowerCase()); n++) candidate = `${base} (${n})`;
  used.add((candidate + ext).toLowerCase());
  return candidate + ext;
}

/** A YAML double-quoted scalar (JSON strings are valid YAML). */
export const yamlStr = (s: unknown) => JSON.stringify(String(s ?? ""));

/** Quote every line, so multi-line highlights stay inside the blockquote. */
export const mdQuote = (text: string) =>
  String(text ?? "").split(/\r?\n/).map((line) => (line.trim() ? `> ${line}` : ">")).join("\n");

/** Text that will not be read as a heading, rule, list or quote when placed at the start of a line. */
export const mdPlain = (text: string) =>
  String(text ?? "")
    .split(/\r?\n/)
    .map((line) => (/^\s*(#|>|[-*_]{3,}\s*$|[-*+]\s|\d+\.\s|=+\s*$)/.test(line) ? `\\${line.trimStart()}` : line))
    .join("  \n");

export const mdLinkText = (s: string) => String(s ?? "").replace(/([[\]\\])/g, "\\$1").replace(/\s+/g, " ").trim();

export const mdUrl = (u: string) => `<${String(u ?? "").replace(/[<>\s]/g, (c) => encodeURIComponent(c))}>`;

export const isoDay = (d: Date | string) => {
  const date = new Date(d);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
};

/** One CSV cell: always quoted, quotes doubled, and spreadsheet formulas neutralised. */
export function csvCell(value: unknown): string {
  let s = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export const csvRow = (cells: unknown[]) => cells.map(csvCell).join(",");

/** A highlight rendered as a Markdown section, shared by the Markdown, Obsidian and AI-pack exports. */
export function mdHighlight(h: ExportHighlight, opts: { heading?: string } = {}): string {
  let md = opts.heading ? `${opts.heading}\n\n` : "";
  md += `${mdQuote(h.text)}\n\n`;
  if (h.sourceUrl) md += `- **Source:** [${mdLinkText(h.pageTitle || h.sourceUrl)}](${mdUrl(h.sourceUrl)})\n`;
  if (h.domain) md += `- **Domain:** ${h.domain}\n`;
  md += `- **Saved:** ${isoDay(h.createdAt)}\n`;
  if (h.tags.length) md += `- **Tags:** ${h.tags.map((t) => `#${t.replace(/\s+/g, "-")}`).join(" ")}\n`;
  if (h.topics.length) md += `- **Topics:** ${h.topics.join(", ")}\n`;
  if (h.notes) md += `- **Notes:**\n\n${mdPlain(h.notes)}\n`;
  return md + `\n---\n\n`;
}

/** A capture rendered as a Markdown section for the AI Brain Pack. */
export function mdCapture(c: ExportCapture): string {
  let md = `## ${mdLinkText(c.title || "Untitled capture")}\n\n`;
  md += `${mdPlain(c.body)}\n\n`;
  md += `- **Folder:** ${mdLinkText(c.folder)}\n`;
  md += `- **Kind:** ${c.kind}\n`;
  md += `- **Source:** ${c.source}\n`;
  md += `- **Saved:** ${isoDay(c.createdAt)}\n`;
  if (c.tags.length) md += `- **Tags:** ${c.tags.map((t) => `#${t.replace(/\s+/g, "-")}`).join(" ")}\n`;
  return md + `\n---\n\n`;
}

const AI_PACK_README = (count: number, sources: number, exported: string, captureCount = 0) => `# My Mind Palace — AI Brain Pack

Exported ${exported} · ${count} highlights from ${sources} sources${captureCount ? ` · ${captureCount} captures` : ""}.

This folder is your personal knowledge base, ready to plug into AI tools.

## What's inside

| File | Use it for |
|---|---|
| \`sources/\` | One Markdown note per web page or document you highlighted. Best for Obsidian, NotebookLM and local AI tools. |
| \`sources.md\` | Index of every source with how many highlights you saved from it. |
| \`highlights.jsonl\` | One highlight per line (JSON). Best for scripts, embeddings and custom RAG pipelines. |${captureCount ? `
| \`captures/\` | One Markdown note per capture folder (Diary, Ideas, Insights…) — entries you dictated or typed yourself. |
| \`captures.jsonl\` | One capture per line (JSON): title, body, folder, kind, source, tags, savedAt. |` : ""}

Every note has a YAML header (title, url, domain, tags, topics, dates), so tools can filter by them.

## Use it with…

- **NotebookLM** — create a notebook, then *Add sources → Upload* and select the files in \`sources/\` (up to 50 per notebook; pick the most relevant ones if you have more). Ask questions across everything you read.
- **ChatGPT or Claude Projects** — create a project and upload \`sources.md\` plus the most relevant files from \`sources/\` as project knowledge. Ask: *"Using my highlights, summarise what I've learned about …"*.
- **Obsidian** — copy the \`sources/\` folder into your vault. Tags and topics become searchable properties; plugins such as Smart Connections or Copilot can chat with them.
- **Local AI (private, offline)** — install Ollama, then a front end such as AnythingLLM or Open WebUI, create a workspace and upload the \`sources/\` folder (or \`highlights.jsonl\`). Nothing leaves your computer.

## Field reference (highlights.jsonl)

\`id\`, \`text\`, \`notes\`, \`tags\` (your tags), \`topics\` (detected automatically), \`sourceUrl\`, \`pageTitle\`, \`domain\`, \`savedAt\` (ISO 8601).

Exported from Mind Palace — https://themindpalace.org
`;

/**
 * The "AI brain pack": per-source Markdown notes, a JSONL file, an index
 * and a README — plus, when captures are given, one Markdown note per
 * capture folder under captures/ and a captures.jsonl.
 */
export function buildAiPack(
  items: ExportHighlight[],
  now = new Date(),
  captureItems: ExportCapture[] = []
): ExportFile[] {
  const bySource = new Map<string, ExportHighlight[]>();
  for (const h of items) {
    const key = h.sourceUrl || `untitled:${h.pageTitle || h.domain || "Unknown"}`;
    const list = bySource.get(key);
    if (list) list.push(h);
    else bySource.set(key, [h]);
  }

  const used = new Set<string>(); // names inside sources/ (top-level files live outside it)
  const files: ExportFile[] = [];
  const index: string[] = [];

  for (const [, group] of bySource) {
    const first = group[0];
    const title = first.pageTitle || first.domain || first.sourceUrl || "Untitled";
    const filename = safeFilename(title, used);
    const tags = [...new Set(group.flatMap((h) => h.tags))];
    const topics = [...new Set(group.flatMap((h) => h.topics))];
    const dates = group.map((h) => isoDay(h.createdAt)).filter(Boolean).sort();

    let md = `---\n`;
    md += `title: ${yamlStr(title)}\n`;
    if (first.sourceUrl) md += `url: ${yamlStr(first.sourceUrl)}\n`;
    if (first.domain) md += `domain: ${yamlStr(first.domain)}\n`;
    md += `highlights: ${group.length}\n`;
    if (dates.length) md += `first_saved: ${dates[0]}\nlast_saved: ${dates[dates.length - 1]}\n`;
    if (tags.length) md += `tags:\n${tags.map((t) => `  - ${yamlStr(t)}`).join("\n")}\n`;
    if (topics.length) md += `topics:\n${topics.map((t) => `  - ${yamlStr(t)}`).join("\n")}\n`;
    md += `source: mind-palace\n---\n\n`;
    md += `# ${mdLinkText(title)}\n\n`;
    if (first.sourceUrl) md += `Source: ${mdUrl(first.sourceUrl)}\n\n`;
    for (const h of group) md += mdHighlight({ ...h, sourceUrl: "", domain: "" }, {});
    files.push({ filename: `sources/${filename}`, content: md });
    index.push(`| [${mdLinkText(title)}](${mdUrl(`sources/${filename}`)}) | ${first.domain || ""} | ${group.length} |`);
  }

  const jsonl = items
    .map((h) =>
      JSON.stringify({
        id: h.id,
        text: h.text,
        notes: h.notes || "",
        tags: h.tags,
        topics: h.topics,
        sourceUrl: h.sourceUrl,
        pageTitle: h.pageTitle,
        domain: h.domain,
        savedAt: new Date(h.createdAt).toISOString(),
      })
    )
    .join("\n");

  // Captures, grouped by folder (Diary, Ideas, Insights, …).
  const captureFiles: ExportFile[] = [];
  if (captureItems.length) {
    const byFolder = new Map<string, ExportCapture[]>();
    for (const c of captureItems) {
      const key = c.folder || "Unfiled";
      const list = byFolder.get(key);
      if (list) list.push(c);
      else byFolder.set(key, [c]);
    }
    const usedCaptureNames = new Set<string>();
    for (const [folder, group] of byFolder) {
      const filename = safeFilename(folder, usedCaptureNames);
      const tags = [...new Set(group.flatMap((c) => c.tags))];
      const dates = group.map((c) => isoDay(c.createdAt)).filter(Boolean).sort();
      let md = `---\n`;
      md += `title: ${yamlStr(folder)}\n`;
      md += `type: mind-palace-captures\n`;
      md += `folder: ${yamlStr(folder)}\n`;
      md += `captures: ${group.length}\n`;
      if (dates.length) md += `first_saved: ${dates[0]}\nlast_saved: ${dates[dates.length - 1]}\n`;
      if (tags.length) md += `tags:\n${tags.map((t) => `  - ${yamlStr(t)}`).join("\n")}\n`;
      md += `source: mind-palace\n---\n\n`;
      md += `# ${mdLinkText(folder)}\n\n> ${group.length} captures from Mind Palace\n\n---\n\n`;
      // Oldest first inside a folder, so a diary reads chronologically.
      const chronological = [...group].sort(
        (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() || a.id - b.id
      );
      for (const c of chronological) md += mdCapture(c);
      captureFiles.push({ filename: `captures/${filename}`, content: md });
    }
    const capturesJsonl = [...captureItems]
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() || a.id - b.id)
      .map((c) =>
        JSON.stringify({
          id: c.id,
          title: c.title,
          body: c.body,
          folder: c.folder,
          kind: c.kind,
          source: c.source,
          tags: c.tags,
          savedAt: new Date(c.createdAt).toISOString(),
        })
      )
      .join("\n");
    captureFiles.push({ filename: "captures.jsonl", content: capturesJsonl + "\n" });
  }

  const exported = isoDay(now);
  return [
    { filename: "README.md", content: AI_PACK_README(items.length, bySource.size, exported, captureItems.length) },
    { filename: "sources.md", content: `# Sources\n\n| Source | Domain | Highlights |\n|---|---|---|\n${index.join("\n")}\n` },
    { filename: "highlights.jsonl", content: jsonl + (jsonl ? "\n" : "") },
    ...files,
    ...captureFiles,
  ];
}
