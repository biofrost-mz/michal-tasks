import ContextPanel from "../insights/ContextPanel.jsx";
import MeetingReview from "../insights/MeetingReview.jsx";
import { usePrefsReload } from "../sync/usePreferenceSync.js";
import NoteAssistant from "./notes/NoteAssistant.jsx";
import { useSpaceSettings } from "../context/workspacePreferences.js";
import { tasksCount } from "./plan/model.js";
import React, { lazy, Suspense, useState, useEffect, useRef, useCallback, useMemo, useImperativeHandle } from 'react'
import { useApp } from '../context/AppContext.jsx'
import { useToast } from '../components/Toast.jsx'
import { useConfirm } from '../components/Confirm.jsx'
import Icon from '../components/Icon.jsx'
import { NOTE_STATUSES } from '../constants.js';
import { relTime } from '../utils.js';
import { clearNoteDraft, listNoteDrafts, loadNoteDraft, saveNoteDraft } from '../utils/noteDraftStorage.js'
import { DesignRoot } from '../design/DesignRoot.jsx'
import { Dialog } from '../design/Controls.jsx';
import { ArrowLeft, CalendarClock, Link2, Palette, History, Sparkles, Maximize2, Minimize2, MoreHorizontal, Tag } from 'lucide-react'
import NotesLibrary from './notes/NotesLibrary.jsx'
import TemplateDialog from './notes/TemplateDialog.jsx'
import ConflictDialog from './notes/ConflictDialog.jsx'
import { startFromDraft } from './notes/draftBase.js'
import { initEditorContent, mdToHtml, nextVersions } from '../components/notes/noteContent.js'
import { downloadNote } from '../components/notes/noteDownload.js'
import NoteSide from './notes/NoteSide.jsx'
import { ProjectGlyph } from '../components/pickers/pickers.jsx'
import NoteDialogs from './notes/NoteDialogs.jsx'
import { Cover, NoteMark, noteCover } from './notes/Cover.jsx'
import { notesKey, readNotePrefs, relatedNotes, cleanTemplateHtml, noteWordCount, noteShortDate, wordsLabel, checklistItems, toggleChecklistItem } from './notes/model.js';
import './notes/notes.css'

const NoteBlockEditor = lazy(() => import('../components/notes/NoteBlockEditor.jsx'));

const CURATED_TAG_COLORS = ["#38bdf8", "#34d399", "#fb7185", "#f472b6", "#fbbf24", "#a78bfa", "#c084fc", "#60a5fa", "#2dd4bf", "#fb923c"];
const getRandomTagColor = () => CURATED_TAG_COLORS[Math.floor(Math.random() * CURATED_TAG_COLORS.length)];

const getTagColor = (tagName, globalTags) => {
  if (!tagName || !globalTags) return null;
  const match = globalTags.find(gt => gt.name.trim().toLowerCase() === tagName.trim().toLowerCase());
  return match ? match.color : null;
};

/* ─── Note CSS injected once ─────────────────── */
const NOTE_CSS_ID = "note-editor-css";
function injectNoteCSS(dk) {
  let el = document.getElementById(NOTE_CSS_ID);
  if (!el) { el = document.createElement("style"); el.id = NOTE_CSS_ID; document.head.appendChild(el); }
  const text  = dk ? "#f1f4f9" : "#1a1e2e";
  const text2 = dk ? "#9ca7ba" : "#6b7280";
  const text3 = dk ? "#6e7a90" : "#9ca3af";
  const bdr   = dk ? "#303646" : "#e5e7ec";
  const codeBg= dk ? "#272c2e" : "#f1f5f9";
  const bqBg  = dk ? "#1d2123" : "#f8fafc";
  const accent= "var(--zt-action, " + (dk ? "#49e68a" : "#00783d") + ")";
  el.textContent = `
.note-ce { color: ${text}; font-size: 16px; line-height: 1.75; outline: none; min-height: 460px; }
.note-ce h1 { font-family:var(--font-ui); font-size: 2em; font-weight: 700; margin: 1.2em 0 .35em; letter-spacing: -.02em; }
.note-ce h2 { font-family:var(--font-ui); font-size: 1.35em; font-weight: 600; margin: 1.1em 0 .3em; letter-spacing: -.01em; color: ${text}; }
.note-ce h3 { font-family:var(--font-ui); font-size: 1.1em; font-weight: 600; margin: .9em 0 .25em; color: ${text2}; }
.note-ce p  { margin: 8px 0; }
.note-ce a  { color: ${accent}; text-decoration: underline; }
.note-ce strong { font-weight: 700; }
.note-ce em     { font-style: italic; }
.note-ce del, .note-ce s { text-decoration: line-through; color: ${text3}; }
.note-ce ul, .note-ce ol { padding-left: 1.6em; margin: .25em 0 .5em; }
.note-ce li { margin: .25em 0; line-height: 1.7; }
.note-ce blockquote { border-left: 3px solid ${accent}; margin: .8em 0; padding: .4em 0 .4em 1.2em; background: ${bqBg}; border-radius: 0 10px 10px 0; color: ${text2}; }
.note-ce blockquote p { margin: 0; }
.note-ce hr { border: none; border-top: 1px solid ${bdr}; margin: 1.4em 0; }
.note-ce code { font-family:'JetBrains Mono',monospace; font-size:.875em; background:${codeBg}; border-radius:4px; padding:1px 6px; color:${dk?"#f472b6":"#db2777"}; }
.note-ce pre { background:${codeBg}; border-radius:10px; padding:14px 18px; overflow-x:auto; margin:.7em 0 .9em; border:1px solid ${bdr}; }
.note-ce pre code { background:none; padding:0; color:${text}; font-size:13px; line-height:1.7; }
.note-ce img { max-width:100%; border-radius:8px; margin:.5em 0; display:block; }
.note-ce table { width:100%; border-collapse:collapse; margin:16px 0; font-size:14px; }
.note-ce th, .note-ce td { border:1px solid ${bdr}; padding:8px 12px; text-align:left; }
.note-ce th { background:${bqBg}; font-weight:700; color:${text2}; }
.note-ce .callout { display:flex; gap:12px; padding:13px 15px; border:1px solid ${accent}25; background:${accent}0e; border-radius:14px; margin:16px 0; }
.note-ce .callout-icon { font-size:18px; flex-shrink:0; line-height:1.6; }
.note-ce [data-type="todo"] { display:flex; gap:9px; align-items:flex-start; margin:6px 0; }
.note-ce [data-type="todo"] input[type="checkbox"] { margin-top:4px; accent-color:${accent}; transform:scale(1.1); cursor:pointer; flex-shrink:0; }
.note-ce [data-type="todo"].done span { text-decoration:line-through; color:${text3}; }
.note-ce:empty:before { content: attr(data-placeholder); color: ${text3}; pointer-events:none; }
.note-blocknote {
  min-height: 460px;
  color: ${text};
  --bn-colors-editor-text: ${text};
  --bn-colors-editor-background: transparent;
}
.note-blocknote .bn-container,
.note-blocknote .bn-editor {
  background: transparent;
  color: ${text};
  font-family: var(--font-body);
}
.note-blocknote .bn-editor {
  padding-inline: 0;
  min-height: 420px;
}
.note-blocknote .bn-block-content {
  font-size: 16px;
  line-height: 1.75;
}
.note-blocknote .bn-block-content a {
  color: ${accent};
}
.notes-workspace {
  width: 100%;
  height: 100%;
  min-height: 0;
  border-radius: 0;
  overflow: hidden;
  border: 0;
  background: var(--bg);
  display: grid;
  grid-template-columns: 318px minmax(0, 1fr) 360px;
  box-shadow: none;
}
.notes-workspace.no-props { grid-template-columns: 318px minmax(0, 1fr); }
.notes-workspace-panel {
  border-right: 1px solid var(--border-soft);
  min-height: 0;
  overflow: hidden;
}
.notes-editor-shell { min-width: 0; min-height: 0; display:flex; overflow:hidden; background: var(--bg); }
.notes-page-empty {
  min-width: 0;
  min-height: 0;
  overflow: auto;
  background: var(--bg);
}
.notes-page-empty .notes-grid-shell {
  width: min(1180px, calc(100% - 56px));
  margin: 0 auto;
  padding: 28px 0 60px;
}
.notes-toolbar-wrap {
  position: sticky;
  top: 0;
  z-index: 6;
  padding: 10px 28px 0;
  background: linear-gradient(180deg, var(--bg) 0%, color-mix(in srgb, var(--bg) 92%, transparent) 70%, transparent 100%);
  pointer-events: none;
}
.notes-toolbar {
  display: flex;
  flex-direction: column;
  gap: 7px;
  width: min(100%, 860px);
  padding: 8px;
  border-radius: 16px;
  border: 1px solid var(--border);
  background: color-mix(in srgb, var(--bg-2) 92%, transparent);
  box-shadow: var(--card-shadow);
  pointer-events: all;
}
.notes-toolbar-main,
.notes-toolbar-sub,
.notes-inline-bubble {
  display: flex;
  align-items: center;
  gap: 5px;
  overflow-x: auto;
  scrollbar-width: none;
}
.notes-toolbar-main::-webkit-scrollbar,
.notes-toolbar-sub::-webkit-scrollbar,
.notes-inline-bubble::-webkit-scrollbar { display:none; }
.notes-toolbar-sub {
  padding-top: 7px;
  border-top: 1px solid var(--border-soft);
}
.notes-quick-label {
  flex: 0 0 auto;
  color: var(--text-4);
  font-size: 10.5px;
  font-weight: 900;
  letter-spacing: .08em;
  text-transform: uppercase;
  padding: 0 4px;
}
.notes-quick-chip {
  height: 29px;
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid var(--border-soft);
  background: rgba(255,255,255,.035);
  color: var(--text-2);
  font-size: 12px;
  font-weight: 800;
}
.notes-quick-chip:hover {
  color: var(--accent);
  border-color: color-mix(in srgb, var(--accent) 32%, transparent);
  background: var(--accent-soft);
  transform: translateY(-1px);
}
.notes-inline-bubble {
  width: max-content;
  max-width: 100%;
  margin: 0 0 14px 86px;
  padding: 6px;
  border: 1px solid var(--border);
  border-radius: 15px;
  background: var(--bg-2);
  box-shadow: var(--card-shadow);
}
.notes-linked-panel,
.notes-state-panel {
  border: 1px solid var(--border-soft);
  border-radius: 16px;
  background: var(--surface);
}
.notes-linked-panel { margin-top: 34px; padding: 16px; }
.notes-linked-grid { display:grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap:10px; }
.notes-linked-item {
  border: 1px solid var(--border-soft);
  border-radius: 12px;
  padding: 12px;
  background: var(--bg-2);
}
.notes-meta-strip {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  padding: 10px;
  border: 1px solid var(--border-soft);
  border-radius: 16px;
  background: rgba(255,255,255,.025);
  margin: 0 0 24px;
}
.notes-meta-item {
  min-width: 0;
  padding: 9px 10px;
  border: 1px solid var(--border-soft);
  border-radius: 12px;
  background: var(--bg-2);
}
.notes-meta-item small {
  display: block;
  margin-bottom: 4px;
  color: var(--text-4);
  font-size: 10px;
  font-weight: 900;
  letter-spacing: .08em;
  text-transform: uppercase;
}
.notes-meta-item span {
  display: block;
  color: var(--text-2);
  font-size: 12.5px;
  font-weight: 800;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.notes-state-panel {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  padding: 14px;
  margin-top: 18px;
  border-style: dashed;
}
.notes-state-card {
  min-height: 104px;
  border: 1px solid var(--border-soft);
  border-radius: 12px;
  background: var(--bg-2);
  padding: 12px;
}
.notes-skeleton { display:grid; gap:7px; }
.notes-skeleton span {
  height: 10px;
  border-radius: 999px;
  background: linear-gradient(90deg, rgba(148,163,184,.08), rgba(148,163,184,.20), rgba(148,163,184,.08));
  background-size: 200% 100%;
  animation: notes-shimmer 1.5s linear infinite;
}
.notes-skeleton span:nth-child(2) { width: 72%; }
.notes-skeleton span:nth-child(3) { width: 46%; }
@keyframes notes-shimmer { to { background-position: -200% 0; } }
@media (max-width: 1180px) {
  .notes-workspace,
  .notes-workspace.no-props { grid-template-columns: 248px minmax(0, 1fr); }
  .notes-props-desktop { display:none !important; }
}
@media (max-width: 860px) {
  .notes-workspace,
  .notes-workspace.no-props {
    width: 100%;
    height: 100%;
    max-height: none;
    border: 0;
    border-radius: 0;
    grid-template-columns: minmax(0, 1fr);
  }
  .notes-workspace-panel { display:none; }
  .notes-toolbar-wrap { padding: 8px 14px 0; }
  .notes-toolbar { width: 100%; }
  .notes-toolbar-sub { display:none; }
  .notes-inline-bubble { display:none; }
  .notes-meta-strip,
  .notes-linked-grid,
  .notes-state-panel { grid-template-columns: 1fr; }
}
@keyframes spin { to { transform: rotate(360deg); } }
  `;
}

/* ─── Pin SVG icon ─────────────────────────── */
function PinIcon({ size = 14, filled = false, color = "currentColor" }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? color : "none"} stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
      <line x1="12" y1="17" x2="12" y2="22" />
      <path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z" />
    </svg>
  );
}

function stripHtmlText(value = "") {
  if (!value) return "";
  return value
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function linkedItemsForNote(note, projects, tasks) {
  const items = [];
  const seen = new Set();
  const add = (type, id, title, meta) => {
    if (!id || seen.has(`${type}:${id}`)) return;
    seen.add(`${type}:${id}`);
    items.push({ type, id, title, meta });
  };
  const projectIds = [note.primaryProjectId, ...(note.extraProjectIds || [])].filter(Boolean);
  const taskIds = [note.primaryTaskId, ...(note.extraTaskIds || [])].filter(Boolean);
  projectIds.forEach(id => {
    const project = projects.find(p => p.id === id);
    if (project) add("project", id, project.name, "Projekt");
  });
  taskIds.forEach(id => {
    const task = tasks.find(tk => tk.id === id);
    if (task) add("task", id, task.title || "Bez názvu", "Úkol");
  });
  return items;
}

/* ─── NoteEditor ────────────────────────────── */
function NoteEditor({ ref, note, onSave, isMobile, onToggleProps, onTogglePin, projects, tasks, addTask, onBack, cover, titlePosition, noteTools, noteSide, relatedPanel, onLook, onHistory, onMenu }) {
  const { userId, activeWorkspaceId, canEditContent, setTaskDetail, openProject, resolveNoteConflict } = useApp();
  const toast = useToast();
  const [focusMode, setFocusMode] = useState(false);
  const blockEditorRef = useRef(null);
  useImperativeHandle(ref, () => ({ openSource: () => blockEditorRef.current?.openSource() }), []);
  // Na telefonu se při psaní místo patičky ukáže lišta formátování, hned nad klávesnicí.
  const [dock, setDock] = useState(null);
  const [writing, setWriting] = useState(false);
  const writingTimer = useRef(null);
  const handleEditorFocus = useCallback((on) => {
    clearTimeout(writingTimer.current);
    if (on) setWriting(true);
    else writingTimer.current = setTimeout(() => setWriting(false), 150);
  }, []);
  useEffect(() => () => clearTimeout(writingTimer.current), []);
  const titleRef = useRef(null);
  const saveTimer = useRef(null);

  // Koncept z tohoto zařízení, pokud ho server ještě nemá. Koncept ze starší verze se nezahodí.
  const { draft: initialDraft, base: initialBase, stale: initialStale } = useMemo(
    () => startFromDraft(loadNoteDraft(userId, activeWorkspaceId, note.id), note),
  // eslint-disable-next-line react-hooks/exhaustive-deps
    [note.id],
  );

  const initialTitle = initialDraft ? initialDraft.title : note.title;
  const initialContent = initialDraft ? initialDraft.content : note.content;

  const titleValueRef = useRef(initialTitle);
  const latestContentRef = useRef(initEditorContent(initialContent));
  // Verze, ze které vychází text v editoru. Mění se jen tehdy, když editor zobrazí jiný text.
  const baseRef = useRef(initialBase);
  const [shown, setShown] = useState({ version: 0, content: initialContent });
  const pendingPayloadRef = useRef(
    initialDraft ? { title: initialTitle, content: initEditorContent(initialContent || "") } : null
  );
  const dirtyRef = useRef(Boolean(initialDraft));
  const mountedRef = useRef(true);
  const noteIdRef = useRef(note.id);
  noteIdRef.current = note.id;
  const userIdRef = useRef(userId);
  userIdRef.current = userId;
  const workspaceIdRef = useRef(activeWorkspaceId);
  workspaceIdRef.current = activeWorkspaceId;
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;
  const saveReqTokenRef = useRef(0);

  const [saveState, setSaveState] = useState(() => {
    if (note.saveError) return "error";
    if (note.persisted === false && note.persistPromise) return "saving";
    if (initialDraft || note.hasUnsavedContent) return "dirty";
    if (note.persisted === false) return "saving";
    if (note.lastSavedAt) return "saved";
    return "idle";
  });
  const saveStateRef = useRef(saveState);
  saveStateRef.current = saveState;
  const [lastSavedAt, setLastSavedAt] = useState(() => note.lastSavedAt || (note.persisted !== false ? note.updatedAt : null));
  const [saveErrorMsg, setSaveErrorMsg] = useState(() => note.saveError || null);

  const [aiOpen, setAiOpen] = useState(false);
  const { value: space } = useSpaceSettings(userId, activeWorkspaceId);

  const flushSave = useCallback(async (force = false) => {
    clearTimeout(saveTimer.current);
    const payload = pendingPayloadRef.current ?? (
      force ? { title: titleValueRef.current, content: initEditorContent(latestContentRef.current || "") } : null
    );
    if (!payload) return { ok: true, reason: "noop" };

    const reqToken = ++saveReqTokenRef.current;
    const reqNoteId = noteIdRef.current;
    pendingPayloadRef.current = null;
    dirtyRef.current = false;
    setSaveState("saving");
    setSaveErrorMsg(null);

    try {
      const res = await onSaveRef.current?.(payload, { base: baseRef.current });
      if (res?.base && noteIdRef.current === reqNoteId) baseRef.current = res.base;
      if (!mountedRef.current || noteIdRef.current !== reqNoteId || saveReqTokenRef.current !== reqToken) {
        return res;
      }
      if (res?.ok && !res?.contentDirty) {
        setSaveState("saved");
        setLastSavedAt(res.savedAt || Date.now());
        setSaveErrorMsg(null);
      } else if (res?.ok && res?.contentDirty) {
        setSaveState("error");
        setSaveErrorMsg((prev) => prev || "Obsah poznámky stále čeká na uložení");
      } else if (res?.reason !== "context_changed" && res?.reason !== "noop") {
        pendingPayloadRef.current = payload;
        dirtyRef.current = true;
        setSaveState("error");
        setSaveErrorMsg(res?.message || "Uložení se nezdařilo");
      }
      return res;
    } catch (err) {
      if (mountedRef.current && noteIdRef.current === reqNoteId && saveReqTokenRef.current === reqToken) {
        pendingPayloadRef.current = payload;
        dirtyRef.current = true;
        setSaveState("error");
        setSaveErrorMsg(err?.message || "Uložení se nezdařilo");
      }
      return { ok: false, error: err };
    }
  }, []);

  const triggerSave = useCallback((data) => {
    const normalizedPayload = {
      ...data,
      content: initEditorContent(data.content || ""),
    };
    pendingPayloadRef.current = normalizedPayload;
    dirtyRef.current = true;
    saveReqTokenRef.current += 1;
    setSaveState("dirty");
    setSaveErrorMsg(null);
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      flushSave();
    }, 700);
  }, [flushSave]);

  // Sledování počátečního DB insertu nově založené poznámky
  useEffect(() => {
    if (note.persisted !== false || !note.persistPromise) return;
    let active = true;
    const targetId = note.id;
    note.persistPromise.then((res) => {
      if (!active || !mountedRef.current || noteIdRef.current !== targetId) return;
      if (dirtyRef.current || saveReqTokenRef.current > 0) return;
      if (res?.ok) {
        setSaveState("saved");
        setLastSavedAt(res.savedAt || Date.now());
        setSaveErrorMsg(null);
      } else if (res?.reason !== "context_changed") {
        setSaveState("error");
        setSaveErrorMsg(res?.message || "Uložení se nezdařilo");
      }
    });
    return () => { active = false; };
  }, [note.id, note.persisted, note.persistPromise]);

  useEffect(() => {
    if (note.saveError && !dirtyRef.current && saveStateRef.current !== "saving") {
      setSaveState("error");
      setSaveErrorMsg(note.saveError);
    } else if (note.hasUnsavedContent && !note.saveError && saveStateRef.current === "saved") {
      setSaveState("dirty");
    } else if (note.lastSavedAt && !note.hasUnsavedContent && !dirtyRef.current && saveStateRef.current === "saving") {
      setLastSavedAt(note.lastSavedAt);
    }
  }, [note.saveError, note.hasUnsavedContent, note.lastSavedAt]);

  useEffect(() => {
    if (dirtyRef.current) {
      baseRef.current ??= note.server ?? null;
      return;
    }
    baseRef.current = note.server ?? null;
    titleValueRef.current = note.title;
    if (titleRef.current && titleRef.current.value !== note.title) titleRef.current.value = note.title;
    // Text změněný jinde se musí i zobrazit, jinak by ho další psaní přepsalo starým.
    const next = initEditorContent(note.content);
    if (next !== latestContentRef.current) {
      latestContentRef.current = next;
      setShown((prev) => ({ version: prev.version + 1, content: note.content }));
    }
  }, [note.id, note.content, note.title, note.server]);

  // Koncept ze starší verze: hned ověřit proti serveru a nabídnout rozhodnutí.
  useEffect(() => {
    if (initialStale && canEditContent) flushSave();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [conflictOpen, setConflictOpen] = useState(true);
  useEffect(() => { if (note.conflict) setConflictOpen(true); }, [note.conflict]);
  const resolveConflict = async (choice) => {
    const mine = { title: titleValueRef.current, content: initEditorContent(latestContentRef.current || "") };
    clearTimeout(saveTimer.current);
    pendingPayloadRef.current = null;
    dirtyRef.current = false;
    saveReqTokenRef.current += 1;
    setSaveErrorMsg(null);
    setSaveState("saving");
    const res = await resolveNoteConflict(note.id, choice, mine);
    if (!mountedRef.current) return;
    if (res?.ok) {
      setSaveState("saved");
      setLastSavedAt(Date.now());
    } else {
      pendingPayloadRef.current = mine;
      dirtyRef.current = true;
      setSaveState("error");
      setSaveErrorMsg(res?.message || "Uložení se nezdařilo");
    }
  };

  // Bezpečný flush čekajících změn při přepnutí poznámky nebo odchodu ze stránky
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimeout(saveTimer.current);
      if (dirtyRef.current && pendingPayloadRef.current) {
        saveNoteDraft(userIdRef.current, workspaceIdRef.current, noteIdRef.current, {
          title: pendingPayloadRef.current.title ?? titleValueRef.current,
          content: pendingPayloadRef.current.content ?? initEditorContent(latestContentRef.current || ""),
          updatedAt: Date.now(),
          baseRevision: baseRef.current?.revision,
        });
        onSaveRef.current?.(pendingPayloadRef.current, { base: baseRef.current });
      }
    };
  }, []);

  // Ochrana proti ztrátě dat při zavření nebo reloadu prohlížeče
  useEffect(() => {
    const persistDraftBeforeLeave = () => {
      if (dirtyRef.current || saveStateRef.current === "saving" || saveStateRef.current === "error") {
        saveNoteDraft(userIdRef.current, workspaceIdRef.current, noteIdRef.current, {
          title: titleValueRef.current,
          content: initEditorContent(latestContentRef.current || ""),
          updatedAt: Date.now(),
          baseRevision: baseRef.current?.revision,
        });
      }
    };
    const onBeforeUnload = (e) => {
      persistDraftBeforeLeave();
      if (dirtyRef.current || saveStateRef.current === "saving" || saveStateRef.current === "error") {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("pagehide", persistDraftBeforeLeave);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("pagehide", persistDraftBeforeLeave);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, []);

  const handleTitleChange = (e) => {
    const nextTitle = e.target.value;
    titleValueRef.current = nextTitle;
    triggerSave({ title: nextTitle, content: latestContentRef.current });
  };

  const handleEditorContentChange = useCallback((content) => {
    latestContentRef.current = content;
    triggerSave({ title: titleRef.current?.value || titleValueRef.current, content });
  }, [triggerSave]);

  const getEditorText = useCallback(() => {
    const text = blockEditorRef.current?.getText()?.trim() || "";
    return text || stripHtmlText(latestContentRef.current || note.content || "");
  }, [note.content]);

  const appendHtml = useCallback((text) => {
    blockEditorRef.current?.appendHtml(text);
    const content = blockEditorRef.current?.getContent?.();
    if (content) {
      latestContentRef.current = content;
      triggerSave({ title: titleRef.current?.value || titleValueRef.current, content });
    }
  }, [triggerSave]);

  const linkedItems = linkedItemsForNote(note, projects, tasks);
  const noteAiEnabled=space.features.ai && ![note.primaryProjectId, ...(note.extraProjectIds || [])].some((id) => space.ai.excluded.includes(id));
  const assistantPanel = (<>
      <ContextPanel kind="note" id={note.id}/>
    <MeetingReview key={"meeting"+note.id} enabled={noteAiEnabled} project={note.primaryProjectId} getNote={()=>({title:titleRef.current?.value||titleValueRef.current||"",content:getEditorText()})}/>
    <NoteAssistant
      key={note.id}
      enabled={noteAiEnabled}
      getNote={() => ({ title: titleRef.current?.value || titleValueRef.current || "", content: getEditorText() })}
      onAppend={(html) => { appendHtml(html); setAiOpen(false); }}
      onTasks={(titles) => {
        titles.forEach((title) => addTask({ title, projectId: note.primaryProjectId || null }, { recover: true, silent: true }));
        toast(`Z poznámky: ${tasksCount(titles.length)}`, "success");
        setAiOpen(false);
      }}
    /></>
  );
  return (
    <div className={`nl-note-workspace${focusMode ? " nl-focus" : ""}`} style={{ display:"flex", flexDirection:"column", height:"100%", overflow:"hidden", position:"relative" }}>
      {/* Topbar */}
      <div className={"nl-editor-top"} style={{ display:"flex", alignItems:"center", justifyContent:"space-between", borderBottom:"1px solid var(--border)", padding:"0 20px", height:54, flexShrink:0, background:"var(--bg-2)" }}>
        <div style={{ display:"flex", alignItems:"center", gap:7, fontSize:13, color:"var(--text-3)", minWidth:0 }}>
                      <button onClick={onBack || (() => window.dispatchEvent(new CustomEvent("notes:open-list")))} style={{ display:"flex", alignItems:"center", justifyContent:"center", width:30, height:30, borderRadius:9, border:"1px solid var(--border)", background:"transparent", color:"var(--text-3)", cursor:"pointer" }} aria-label="Otevřít seznam poznámek">
              <ArrowLeft size={16}/>
            </button>
          <span className="nl-breadcrumb">Poznámky</span>
          <span className="nl-breadcrumb" style={{ opacity:.5 }}>›</span>
          <span className="nl-breadcrumb" style={{ color:"var(--text)", fontWeight:600, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{note.title || "Bez názvu"}</span>
          <span style={{
            width: 7, height: 7, borderRadius: "50%", flexShrink: 0,
            background: saveState === "error" ? "#ef4444" : (saveState === "saving" || saveState === "dirty") ? "#f59e0b" : "#22c55e",
            boxShadow: saveState === "error" ? "0 0 12px rgba(239,68,68,.5)" : "0 0 12px rgba(34,197,94,.45)",
          }} />
          {!isMobile && (
            <span style={{ color: saveState === "error" ? "#ef4444" : "var(--text-3)", whiteSpace: "nowrap" }}>
              {saveState === "saving"
                ? "Ukládám…"
                : saveState === "dirty"
                  ? "Neuložené změny"
                  : saveState === "error"
                    ? "Uložení se nezdařilo"
                    : lastSavedAt
                      ? `Uloženo (${relTime(lastSavedAt)})`
                      : "Uloženo"}
            </span>
          )}
        </div>
        <div style={{ display:"flex", alignItems:"center", gap:6, flexShrink:0 }}>
          {saveState === "saving" && (isMobile) && (
            <span style={{ fontSize:11, color:"var(--text-3)", display:"flex", alignItems:"center", gap:4 }}>
              <span style={{ animation:"spin .7s linear infinite", display:"inline-block" }}>◌</span> Ukládám…
            </span>
          )}

          {saveState === "saved" && (isMobile) && (
            <span style={{ fontSize:11, color:"#22c55e", display:"flex", alignItems:"center", gap:4 }}>
              <Icon name="check" size={11} color="#22c55e" strokeWidth={2.5} /> Uloženo
            </span>
          )}
          {saveState === "error" && (
            <button
              type="button"
              onClick={() => (note.conflict ? setConflictOpen(true) : flushSave(true))}
              title={
                note.localDraftSaved === false
                  ? `${saveErrorMsg || "Uložení se nezdařilo"} (lokální zálohu v prohlížeči se nepodařilo zapsat)`
                  : (saveErrorMsg || "Zkusit uložit znovu")
              }
              style={{ fontSize:11, color:"#ef4444", background:"rgba(239,68,68,.12)", border:"1px solid rgba(239,68,68,.38)", borderRadius:6, padding:"3px 8px", fontWeight:700, cursor:"pointer" }}
            >
              {note.conflict ? "Změněno i jinde · Vyřešit" : note.localDraftSaved === false
                ? "Uložení i lokální záloha selhaly · Zkusit znovu"
                : "Uložení se nezdařilo · Zkusit znovu"}
            </button>
          )}

          <button disabled={!canEditContent} aria-label={note.pinned?"Odepnout poznámku":"Připnout poznámku"} aria-pressed={!!note.pinned} onClick={onTogglePin} style={{ display:"flex", alignItems:"center", gap:5, padding:"5px 10px", borderRadius:8, border:`1px solid ${note.pinned ? "#f59e0b" : "var(--border)"}`, background:note.pinned ? "#f59e0b18" : "transparent", color:note.pinned ? "var(--zt-warning, #f59e0b)" : "var(--text-3)", fontSize:12, fontWeight:700, cursor:"pointer" }}>
            <PinIcon size={13} filled={note.pinned} color="currentColor" />
          </button>
          <>
            <button type="button" className="nl-editor-icon" aria-label={focusMode ? "Ukončit soustředění" : "Režim soustředění"} aria-pressed={focusMode} onClick={() => setFocusMode(v => !v)}>{focusMode ? <Minimize2 size={17}/> : <Maximize2 size={17}/>}</button>
            <button type="button" className="nl-editor-icon" aria-label="Možnosti poznámky" onClick={onMenu}><MoreHorizontal size={19}/></button>
          </>

        </div>
      </div>

      {note.conflict && conflictOpen && (
        <ConflictDialog
          mine={{ title: titleValueRef.current, content: latestContentRef.current }}
          theirs={note.conflict}
          onResolve={resolveConflict}
          onClose={() => setConflictOpen(false)}
        />
      )}

      {/* AI Panel */}
      {aiOpen && (<Dialog open title="Asistent poznámky" onClose={() => setAiOpen(false)}>{assistantPanel}</Dialog>)}

      {/* Scrollable editor area */}
      <div className={"nl-editor-scroll"} style={{ flex:1, overflow:"auto", position:"relative" }}>
        {/* Page content */}
        <div className={"nl-editor-grid"}>
        <div className={"nl-editor"} style={{ width:"min(1040px, calc(100% - 72px))", margin:"0 auto", padding:"24px 0 100px" }}>
          <div className={`nl-editor-heading${titlePosition === "below" ? " nl-title-below" : ""}`}>
          <Cover color={cover?.color||0}/>
          {/* Page icon */}
          <div
            style={{ width:44, height:44, borderRadius:12, display:"grid", placeItems:"center", fontSize:23, background:"rgba(255,255,255,.045)", border:"1px solid var(--border)", marginBottom:16, cursor:"text" }}
            title="Klikni pro změnu ikony / emoji"
            onClick={() => {
              onLook?.();return;

            }}
          >
            <NoteMark note={note} cover={cover}/>
          </div>

          {/* Title */}
          <input
            ref={titleRef}
            defaultValue={initialTitle}
            readOnly={!canEditContent}
            onChange={handleTitleChange}
            placeholder="Nová poznámka"
            style={{
              width:"100%", border:"none", background:"transparent", color:"var(--text)", outline:"none",
              fontFamily:"var(--font-ui)",
              fontSize:"clamp(32px, 4vw, 50px)", fontWeight:900, letterSpacing:"-.04em", lineHeight:1.04,
              marginBottom:14, display:"block",
            }}
          />

          </div>
          {/* Meta-line */}

          {!focusMode && noteTools?.(["idle","saved"].includes(saveState) && !dirtyRef.current)}
          <div className="note-blocknote">
            <Suspense fallback={
              <div style={{ minHeight: 260, display: "grid", placeItems: "center", color: "var(--text-3)", fontSize: 13, fontWeight: 700 }}>
                Načítám editor...
              </div>
            }>
              <NoteBlockEditor
                key={shown.version}
                ref={blockEditorRef}
                noteId={note.id}
                content={shown.content}
                title={note.title}
                editable={canEditContent !== false}
                toolbar={!focusMode}
                compact={isMobile}
                toolbarHost={isMobile ? (writing ? dock : null) : undefined}
                toolbarEnd={isMobile ? null : <button type="button" className="nl-foot-ai" aria-expanded={aiOpen} onClick={() => setAiOpen(true)}><Sparkles size={15}/> Asistent</button>}
                onFocusChange={handleEditorFocus}
                onContentChange={handleEditorContentChange}
              />
            </Suspense>
          </div>

          <div className="notes-linked-panel">
            <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", gap:12, marginBottom:12 }}>
              <b style={{ fontSize:14, color:"var(--text)" }}><><Link2 size={15}/> Navázané položky</></b>
              <small style={{ color:"var(--text-3)" }}>{linkedItems.length} aktivní vazby</small>
            </div>
            {linkedItems.length > 0 ? (
              <div className="notes-linked-grid">
                {linkedItems.map(item => (
                  <button type="button" key={`${item.type}:${item.id}`} className="notes-linked-item nl-linked-button" onClick={() => item.type === "task" ? setTaskDetail(item.id) : openProject(item.id)}>
                    <small style={{ display:"block", color:"var(--text-3)", fontSize:11, marginBottom:5 }}>{item.meta}</small>
                    <span style={{ display:"block", color:"var(--text)", fontSize:13, fontWeight:850, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{item.title}</span>
                  </button>
                ))}
              </div>
            ) : (
              <div style={{ color:"var(--text-3)", fontSize:13 }}>Poznámka zatím není připojená k úkolu ani projektu.</div>
            )}
            <button onClick={onToggleProps} style={{ width:"100%", marginTop:12, height:34, borderRadius:10, border:"1px solid var(--border)", background:"transparent", color:"var(--text-2)", fontWeight:800, fontSize:12 }}>
              + Připojit další vazbu
            </button>
          </div>
          {relatedPanel}

        </div>
        {!focusMode && !isMobile && noteSide?.(["idle","saved"].includes(saveState) && !dirtyRef.current)}
        </div>
      </div>
      {isMobile && <div className="ne-dock" ref={setDock}/>}
      {!focusMode && !(isMobile && writing) && <div className="nl-editor-foot"><span>{wordsLabel(noteWordCount(note.content))}</span><div><button type="button" className="nl-foot-link" onClick={onHistory}><History size={15}/> Historie</button><button type="button" className="nl-foot-ai" disabled={!canEditContent} aria-expanded={aiOpen} onClick={() => setAiOpen(v => !v)}><Sparkles size={15}/> Asistent</button></div></div>}
    </div>
  );
}

/* ─── NotesPage ─────────────────────────────── */
export default function NotesPage() {
  const {userId,activeWorkspaceId,uiSettings}=useApp();
  const content=<NotesWorkspace key={notesKey(userId,activeWorkspaceId)}/>;
  return <DesignRoot className="nl-root" settings={uiSettings}>{content}</DesignRoot>;
}

function NotesWorkspace() {
  const {
    dk,
    notes,
    deletedNotes = [],
    notesLoadError = null,
    addNote,
    updateNote,
    restoreOrphanNoteDraft,
    deleteNote,
    restoreNote,
    refetchAll,
    projects,
    tags: globalTags = [],
    addTag: createGlobalTag,
    tasks,
    addTask,
    openNoteId,
    setTaskDetail,
    openProject,
    setOpenNoteId,
    isMobile,
    loaded,
    userId,
    activeWorkspaceId,
    canEditContent = true,
  } = useApp();
  const toast   = useToast();
  const confirm = useConfirm();

  const [selId,          setSelId]          = useState(null);
  const [mobileView,     setMobileView]     = useState("list");
  const [templatePicker, setTemplatePicker] = useState(false);
  const [notesView,      setNotesView]      = useState("gallery"); // "editor" | "gallery"
  const [prefs,setPrefs] = useState(()=>readNotePrefs(notesKey(userId,activeWorkspaceId)));
  const prefsRef=useRef(prefs);
  const prefsKey=notesKey(userId,activeWorkspaceId);
  usePrefsReload(prefsKey,()=>{const next=readNotePrefs(prefsKey);prefsRef.current=next;setPrefs(next);});
  const [sourceTemplate,setSourceTemplate]=useState(null);
  const [noteDialog,setNoteDialog]=useState("");
  const noteEditorRef=useRef(null);
  const [editorVersion,setEditorVersion]=useState(0);
  const alive=useRef(true);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[]);
  const savePrefs=useCallback(next=>{
    try {localStorage.setItem(prefsKey,JSON.stringify(next));prefsRef.current=next;if(alive.current)setPrefs(next);return true;}
    catch {if(alive.current)toast("Nastavení poznámek se nepodařilo uložit","error");return false;}
  },[prefsKey,toast]);
  const openNote=(id)=>{
    if(!notes.some(n=>n.id===id))return;
    setSelId(id);setNotesView("editor");setMobileView("detail");
    {const current=prefsRef.current;savePrefs({...current,recent:[id,...current.recent.filter(x=>x!==id)].slice(0,10)});}
  };
  const backToLibrary=()=>{setNotesView("gallery");setMobileView("list");};
  const saveNote=async(id,payload,options)=>{
    const previous=notes.find(n=>n.id===id);
    const recordVersion=previous?.persisted!==false && !previous?.hasUnsavedContent && previous && (Object.hasOwn(payload,"content") && previous.content!==payload.content || Object.hasOwn(payload,"title") && previous.title!==payload.title);
    const result=await updateNote(id,payload,options);
    if(recordVersion&&result?.ok&&!result.contentDirty){
      const current=readNotePrefs(prefsKey),versions=current.versions[id]||[];
      const next=nextVersions(versions,previous,Date.now(),{converted:noteWordCount(previous.content)>0});
      if(next!==versions)savePrefs({...current,versions:{...current.versions,[id]:next}});
    }
    return result;
  };
  const [dismissedDraftIds, setDismissedDraftIds] = useState([]);
  const [draftRefreshTick, setDraftRefreshTick] = useState(0);

  useEffect(() => {
    setDismissedDraftIds([]);
  }, [userId, activeWorkspaceId]);

  const orphanDrafts = useMemo(() => {
    if (!userId || !loaded) return [];
    void draftRefreshTick;
    return listNoteDrafts(userId, activeWorkspaceId).filter(
      (d) =>
        !notes.some((n) => n.id === d.id)
        && !deletedNotes.some((n) => n.id === d.id)
        && !dismissedDraftIds.includes(d.id)
    );
  }, [userId, activeWorkspaceId, loaded, notes, deletedNotes, dismissedDraftIds, draftRefreshTick]);

  const handleRestoreOrphanDraft = (draft) => {
    const restored = restoreOrphanNoteDraft?.(draft);
    if (restored?.id) {
      setSelId(restored.id);
      setNotesView("editor");
      if (isMobile) {
        setMobileView("detail");
      }
    }
    setDraftRefreshTick((v) => v + 1);
  };

  const handleDismissOrphanDraft = (draft) => {
    clearNoteDraft(userId, activeWorkspaceId, draft.id);
    setDismissedDraftIds((prev) => (prev.includes(draft.id) ? prev : [...prev, draft.id]));
    setDraftRefreshTick((v) => v + 1);
  };

  useEffect(() => { injectNoteCSS(dk); }, [dk]);

  useEffect(() => {
    if (openNoteId) {
      setSelId(openNoteId);
      setNotesView("editor");
      setOpenNoteId(null);
      if (isMobile) {
        setMobileView("detail");
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openNoteId]);

  useEffect(() => {
    if (!selId) return;
    if (!notes.some(n => n.id === selId)) setSelId(null);
  }, [notes, selId]);

  useEffect(() => {
    const handler = e => {
      const tag = document.activeElement?.tagName;
      if (tag==="INPUT"||tag==="TEXTAREA") return;
      if ((e.ctrlKey||e.metaKey)&&e.key==="n"&&canEditContent) { e.preventDefault(); setSourceTemplate(null);setTemplatePicker(true); }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [canEditContent]);

  const handleCreate = () => { if(canEditContent){setSourceTemplate(null);setTemplatePicker(true);} };

  const handleCreateFromTemplate = (tpl) => {
    if (!canEditContent) return;
    const n = addNote({ title: tpl.title, content: tpl.html ? initEditorContent(tpl.content) : mdToHtml(tpl.content) });
    if (!n?.id) return;
    setSelId(n.id);
    setNotesView("editor");
    setTemplatePicker(false);
    setSourceTemplate(null);
    if (isMobile) {
      setMobileView("detail");
    }
  };

  const handleDelete = async (id) => {
    if (!canEditContent || !await confirm("Přesunout poznámku do koše?", { confirmLabel: "Do koše" }) || !alive.current) return;
    const deletion = deleteNote(id);
    const remaining = notes.filter(n => n.id !== id);
    if (isMobile) {
      setSelId(remaining.length > 0 ? remaining[0].id : null);
      setMobileView("list");
    } else {
      setSelId(null);
    }
    backToLibrary();
    const result = await deletion;
    if (result?.ok && alive.current) toast({ title: "Poznámka je v koši", action: { label: "Vrátit", run: () => restoreNote(id) ?? { ok: false } } }, "success");
  };

  const selNote = notes.find(n => n.id === selId) || null;
  const templateModal = templatePicker && (<TemplateDialog blank={templatePicker==="blank"} prefs={prefs} savePrefs={savePrefs} source={sourceTemplate} canEdit={canEditContent} convert={mdToHtml} onSelect={handleCreateFromTemplate} onClose={()=>{setTemplatePicker(false);setSourceTemplate(null);}}/>);
  const noteAction = (action,n) => {
    if(!n||!canEditContent)return;
    if(action==="pin")updateNote(n.id,{pinned:!n.pinned});
    if(action==="archive")updateNote(n.id,{archived:!n.archived});
    if(action==="duplicate"){const copy=addNote({title:`${n.title||"Poznámka"} · kopie`,content:cleanTemplateHtml(initEditorContent(n.content)),tags:n.tags,icon:n.icon,status:"draft"});if(copy?.id){setSelId(copy.id);setNotesView("editor");setMobileView("detail");}}
    if(action==="template"){setSourceTemplate({...n,content:initEditorContent(n.content)});setTemplatePicker(true);}
    if(action==="source")noteEditorRef.current?.openSource();
    if(action==="delete")handleDelete(n.id);
  };
  const noteProject=projects.find(p=>p.id===selNote?.primaryProjectId);
  const related=relatedNotes(selNote,notes,prefs.links[selId]||[]);
  const noteTools=()=>selNote&&(
    <>
      <div className="nl-editor-pill-row">
        <button type="button" className="nl-meta-pill" onClick={()=>setNoteDialog("properties")}>
          <i style={{background:(NOTE_STATUSES[selNote.status]||NOTE_STATUSES.draft).color}}/>
          {(NOTE_STATUSES[selNote.status]||NOTE_STATUSES.draft).label}
        </button>
        <button type="button" className="nl-meta-pill" onClick={()=>setNoteDialog("properties")}><ProjectGlyph project={noteProject} size={16}/><span>{noteProject?.name || "Bez projektu"}</span></button>
        {(selNote.tags||[]).slice(0,1).map(t=>(
          <button type="button" key={t} className="nl-meta-tag" style={{"--note-tag":getTagColor(t,globalTags)||"var(--zt-muted)"}} aria-label={`Štítky: ${selNote.tags.join(", ")}`} onClick={()=>setNoteDialog("properties")}><Tag size={14}/><span>{t}</span>{selNote.tags.length>1&&<b>+{selNote.tags.length-1}</b>}</button>
        ))}
        {!(selNote.tags||[]).length && <button type="button" className="nl-meta-pill" onClick={()=>setNoteDialog("properties")}><Tag size={14}/> Štítky</button>}
      </div>
      <div className="nl-editor-tools nl-editor-quiet-tools">
        <button type="button" onClick={()=>setNoteDialog("review")}><CalendarClock size={14}/>{noteShortDate(prefs.review[selId])||"Vrátit se"}</button>
        <button type="button" onClick={()=>setNoteDialog("links")}><Link2 size={14}/> Souvislosti</button>
        <button type="button" onClick={()=>setNoteDialog("cover")}><Palette size={14}/> Vzhled</button>
      </div>
    </>
  );
  const noteSide=(saved)=>selNote&&(
    <NoteSide
      note={selNote}
      cover={noteCover(selNote,prefs)}
      project={projects.find(p=>p.id===selNote.primaryProjectId)}
      review={prefs.review[selId]}
      linked={linkedItemsForNote(selNote,projects,tasks)}
      related={related}
      words={noteWordCount(selNote.content)}
      canEdit={canEditContent}
      saved={saved}
      onDialog={setNoteDialog}
      onOpenItem={item=>item.type==="task"?setTaskDetail(item.id):openProject(item.id)}
      onOpenNote={openNote}
      onTemplate={()=>noteAction("template",selNote)}
      onExport={format=>downloadNote(selNote,format)}
      onSource={()=>noteEditorRef.current?.openSource()}
    />
  );
  const relatedPanel=selNote&&(
    <>
      {related.length>0&&(
        <div className="nl-related">
          <div className="nl-related-head">
            <strong><Link2 size={15}/> Podobné poznámky</strong>
            <button type="button" className="nl-link" onClick={()=>setNoteDialog("links")}>Spravovat</button>
          </div>
          {related.map(({note,reasons})=>(
            <button type="button" className="nl-note-row-btn" key={note.id} onClick={()=>openNote(note.id)}>
              <NoteMark note={note} cover={noteCover(note,prefs)}/>
              <span className="nl-note-row-text"><strong>{note.title||"Bez názvu"}</strong><small>{reasons.join(" · ")}</small></span>
            </button>
          ))}
        </div>
      )}

    </>
  );
  const noteModal = selNote && noteDialog && (
    <NoteDialogs
      kind={noteDialog}
      note={selNote}
      notes={notes}
      projects={projects}
      tasks={tasks}
      onCreateTag={canEditContent ? (name, color) => createGlobalTag({name, color: color || getRandomTagColor()}) : undefined}
      onAction={action => {setNoteDialog("");noteAction(action,selNote)}}
      tags={globalTags}
      prefs={prefs}
      savePrefs={savePrefs}
      canEdit={canEditContent}
      onUpdateNote={(patch)=>saveNote(selId,patch)}
      onClose={()=>setNoteDialog("")}
      onOpenNote={openNote}
      onRestoreVersion={async(v)=>{
        setNoteDialog("");
        if(!await confirm("Obnovit tuto verzi poznámky?",{confirmLabel:"Obnovit",confirmColor:"var(--zt-action)"})||!alive.current)return;
        const result=await saveNote(selId,{title:v.title,content:v.content});
        if(result?.ok&&!result.contentDirty){setNoteDialog("");setEditorVersion(n=>n+1);}
      }}
    />
  );

  const handleExportMD = useCallback(() => {
    if (selNote) downloadNote(selNote, "md");
  }, [selNote]);

  useEffect(() => {
    const createHandler = () => {if(canEditContent){setSourceTemplate(null);setTemplatePicker(true);}};
    const exportHandler = () => handleExportMD();
    const listHandler = () => {setMobileView("list");setNotesView("gallery");};
    window.addEventListener("notes:create", createHandler);
    window.addEventListener("notes:export-md", exportHandler);
    window.addEventListener("notes:open-list", listHandler);
    return () => {
      window.removeEventListener("notes:create", createHandler);
      window.removeEventListener("notes:export-md", exportHandler);
      window.removeEventListener("notes:open-list", listHandler);
    };
  }, [handleExportMD, canEditContent]);

  const showList = mobileView === "list";
  const showDetail = mobileView === "detail";

  if (!loaded) {
    return (
      <div style={{ padding: "16px", display: "flex", flexDirection: "column", gap: 8 }}>
        {[...Array(3)].map((_, i) => {
          const skVars = dk ? { "--sk-base": "#1e2130", "--sk-hl": "#262b3d" } : { "--sk-base": "#e8e8ed", "--sk-hl": "#f5f5f7" };
          return (
            <div key={i} style={{ padding: "16px", borderRadius: 14, border: "1px solid var(--border)", background: "var(--surface)", ...skVars }}>
              <div className="skeleton" style={{ height: 16, width: "60%", borderRadius: 6, marginBottom: 10 }} />
              <div className="skeleton" style={{ height: 11, width: "100%", borderRadius: 6, marginBottom: 6 }} />
              <div className="skeleton" style={{ height: 11, width: "80%", borderRadius: 6, marginBottom: 6 }} />
              <div className="skeleton" style={{ height: 10, width: 80, borderRadius: 6, marginTop: 12 }} />
            </div>
          );
        })}
      </div>
    );
  }

  if(notesView==="gallery" || !selNote || (isMobile && showList)) return <>{templateModal}<NotesLibrary notes={notes} projects={projects} tags={globalTags} onOpen={openNote} onCreate={handleCreate} onBlank={()=>{setSourceTemplate(null);setTemplatePicker("blank")}} canEdit={canEditContent} prefs={prefs} savePrefs={savePrefs} onAction={noteAction} notesLoadError={notesLoadError} onRetry={refetchAll} orphanDrafts={orphanDrafts} onRestore={handleRestoreOrphanDraft} onDismiss={handleDismissOrphanDraft} getChecklist={note=>checklistItems(initEditorContent(note.content))} onChecklist={async(note,item,checked=true)=>{if(!canEditContent||note.hasUnsavedContent)return;const content=toggleChecklistItem(initEditorContent(note.content),item.index,checked);if(content!==null)await saveNote(note.id,{content});}}/></>;
  if (!isMobile) {
    return (
      <div style={{ height: "100%", minHeight: 0, position: "relative" }}>
        {templateModal}
        {noteModal}

        <div className={`notes-workspace ${"nl-centered-workspace"} no-props`}>

            <div className="notes-editor-shell">
              <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden", minWidth: 0, background: "var(--bg)" }}>
                <NoteEditor
                  key={selNote.id+":"+editorVersion}
                  ref={noteEditorRef}
                  note={selNote}
                  onSave={(upd,options) => saveNote(selNote.id,upd,options)}
                  onBack={backToLibrary}
                  cover={noteCover(selNote,prefs)}
                  titlePosition={prefs.titlePosition}
                  onLook={()=>setNoteDialog("cover")}
                  onHistory={()=>setNoteDialog("versions")}
                  onMenu={()=>setNoteDialog("menu")}
                  noteTools={noteTools}
                  noteSide={noteSide}
                  relatedPanel={relatedPanel}
                  dk={dk}
                  isMobile={false}
                  onToggleProps={() => (setNoteDialog("properties"))}
                  onDelete={() => handleDelete(selNote.id)}
                  onTogglePin={() => updateNote(selNote.id, { pinned: !selNote.pinned })}
                  projects={projects}
                  tasks={tasks}
                  addTask={addTask}
                />
              </div>
            </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", height: "100%", overflow: "hidden" }}>
      {templateModal}
      {noteModal}


      {showDetail && (
        <div style={{ flex: 1, display: "flex", overflow: "hidden", minWidth: 0 }}>
          <div style={{ position: "absolute", top: 0, left: 0, right: 0, display: "none", alignItems: "center", gap: 8, padding: "12px 16px", borderBottom: "1px solid var(--border)", background: "var(--bg-2)", zIndex: 50 }}>
            <button onClick={() => setMobileView("list")} style={{ background: "none", border: "none", color: "var(--accent)", display: "flex", alignItems: "center", gap: 4, cursor: "pointer", fontSize: 13, fontWeight: 600 }}>
              <Icon name="chevron-left" size={16} color="var(--accent)" strokeWidth={2.5} />
              Zpět
            </button>
            <span style={{ flex: 1, fontSize: 13, fontWeight: 600, color: "var(--text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {selNote?.title || "Nová poznámka"}
            </span>
          </div>

          <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden", minWidth: 0, background: "var(--bg)" }}>
            {selNote ? (
              <NoteEditor
                key={selNote.id+":"+editorVersion}
                  ref={noteEditorRef}
                note={selNote}
                onSave={(upd,options) => saveNote(selNote.id,upd,options)}
                onBack={backToLibrary}
                cover={noteCover(selNote,prefs)}
                  titlePosition={prefs.titlePosition}
                onLook={()=>setNoteDialog("cover")}
                onHistory={()=>setNoteDialog("versions")}
                onMenu={()=>setNoteDialog("menu")}
                noteTools={noteTools}
                relatedPanel={relatedPanel}
                dk={dk}
                isMobile
                onToggleProps={() => setNoteDialog("properties")}
                onDelete={() => handleDelete(selNote.id)}
                onTogglePin={() => updateNote(selNote.id, { pinned: !selNote.pinned })}
                    projects={projects}
                    tasks={tasks}
                    addTask={addTask}
                  />
            ) : (
              <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", color: "var(--text-3)", gap: 12 }}>
                <div style={{ opacity: 0.08 }}><Icon name="file-text" size={72} color="var(--text)" strokeWidth={0.75} /></div>
                <div style={{ fontSize: 16, fontWeight: 700, color: "var(--text-2)", fontFamily: "var(--font-ui)" }}>Žádná poznámka vybrána</div>
                <div style={{ fontSize: 13 }}>Vyber ze seznamu nebo vytvoř novou</div>
                <button onClick={handleCreate} style={{ marginTop: 4, padding: "9px 22px", borderRadius: 10, border: "none", background: "var(--accent)", color: "var(--bg)", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
                  + Nová poznámka
                </button>
              </div>
            )}
          </div>

        </div>
      )}
    </div>
  );
}
