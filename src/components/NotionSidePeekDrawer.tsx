import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowUpRight,
  Check,
  CheckSquare,
  ChevronRight,
  Code2,
  Copy,
  FileText,
  FolderTree,
  Heading1,
  Heading2,
  Info,
  Link2,
  List,
  Minus,
  Plus,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import { formatTimeShort } from '../lib/appwriteConfig';
import { extractDocTitle } from '../lib/productivity';
import {
  formatWikiLink,
  getWikiBreadcrumbs,
  wouldCreateCycle,
  type WikiIndex,
  type WikiPageRecord,
} from '../lib/wikiLinks';
import type { ChatMessage, ChatUser, DatabaseMeta } from '../types/chat';
import { DatabaseCard } from './DatabaseCard';
import { NotionBlockRenderer, toggleChecklistLine } from './NotionBlockRenderer';

interface NotionSidePeekDrawerProps {
  message: ChatMessage | null;
  wikiPage?: WikiPageRecord | null;
  wikiIndex?: WikiIndex;
  currentUserId?: string;
  members?: ChatUser[];
  canEditDoc?: boolean;
  onClose: () => void;
  onUpdateDatabase: (messageId: string, nextDb: DatabaseMeta) => void;
  onToggleChecklist: (messageId: string, nextText: string) => void;
  onSaveDocText?: (messageId: string, nextText: string) => Promise<void> | void;
  onSaveWikiPage?: (page: WikiPageRecord, nextTitle: string, nextContent: string) => Promise<void> | void;
  onDeleteWikiPage?: (pageId: string) => void;
  onOpenWikiPage?: (page: WikiPageRecord) => void;
  onNavigateWikiLink?: (target: { title: string; id?: string }) => void;
  onCreateSubPage?: (title: string, parentId: string) => WikiPageRecord;
  onMovePage?: (pageId: string, newParentId: string | null) => void;
  onJumpToMessage?: (conversationId: string, messageId: string) => void;
}

export function NotionSidePeekDrawer({
  message,
  wikiPage = null,
  wikiIndex,
  currentUserId,
  members = [],
  canEditDoc = false,
  onClose,
  onUpdateDatabase,
  onToggleChecklist,
  onSaveDocText,
  onSaveWikiPage,
  onDeleteWikiPage,
  onOpenWikiPage,
  onNavigateWikiLink,
  onCreateSubPage,
  onMovePage,
  onJumpToMessage,
}: NotionSidePeekDrawerProps) {
  const [docMode, setDocMode] = useState<'preview' | 'write'>('preview');
  const [titleDraft, setTitleDraft] = useState('');
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [selectedRowId, setSelectedRowId] = useState<string | null>(null);
  const [addingChild, setAddingChild] = useState(false);
  const [childTitle, setChildTitle] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const rawMessage = message || wikiPage?.rawMessage || null;
  const isCustomWiki = Boolean(wikiPage && wikiPage.source === 'wiki');
  const activeKey = wikiPage?.id || (rawMessage ? `msg:${rawMessage.id}` : null);

  const resolvedTitle = wikiPage
    ? wikiPage.title
    : rawMessage
    ? rawMessage.attachment?.database?.isDatabase
      ? rawMessage.attachment.database.title || 'Untitled table'
      : extractDocTitle(rawMessage)
    : '';
  const resolvedText = isCustomWiki ? wikiPage!.content : rawMessage?.text || '';

  useEffect(() => {
    if (!activeKey) return;
    setTitleDraft(resolvedTitle);
    setDraft(resolvedText);
    setDocMode('preview');
    setSaveError(null);
    setSelectedRowId(null);
    setAddingChild(false);
    setChildTitle('');
  }, [activeKey]);

  // Keep draft synced when viewing a checklist toggle outside Write mode
  useEffect(() => {
    if (!activeKey || docMode === 'write') return;
    setDraft(resolvedText);
    setTitleDraft(resolvedTitle);
  }, [resolvedText, resolvedTitle, activeKey, docMode]);

  useEffect(() => {
    if (!activeKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedRowId) {
          setSelectedRowId(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeKey, selectedRowId, onClose]);

  const breadcrumbs = useMemo(() => {
    if (!wikiPage || !wikiIndex) return [];
    return getWikiBreadcrumbs(wikiPage.id, wikiIndex.pagesById);
  }, [wikiPage, wikiIndex]);

  const childPages = useMemo(() => {
    if (!wikiPage || !wikiIndex) return [];
    return wikiPage.childrenIds
      .map((id) => wikiIndex.pagesById.get(id))
      .filter((p): p is WikiPageRecord => Boolean(p))
      .sort((a, b) => a.title.localeCompare(b.title));
  }, [wikiPage, wikiIndex]);

  const parentCandidates = useMemo(() => {
    if (!wikiPage || !wikiIndex) return [];
    return wikiIndex.pages
      .filter(
        (candidate) =>
          candidate.id !== wikiPage.id &&
          !wouldCreateCycle(wikiPage.id, candidate.id, wikiIndex.pagesById)
      )
      .sort((a, b) => a.title.localeCompare(b.title));
  }, [wikiPage, wikiIndex]);

  if (!activeKey) return null;

  const databaseMeta = rawMessage?.attachment?.database?.isDatabase
    ? rawMessage.attachment.database
    : null;

  const isDirty =
    !databaseMeta &&
    (draft !== resolvedText || (isCustomWiki && titleDraft.trim() !== resolvedTitle));
  const editableDoc =
    !databaseMeta &&
    (isCustomWiki ? Boolean(onSaveWikiPage) : canEditDoc && Boolean(onSaveDocText));
  const backlinks = wikiPage?.backlinks || [];
  const authorLabel = wikiPage?.authorName || rawMessage?.senderName || '';
  const createdAtIso = wikiPage?.updatedAt || rawMessage?.createdAt || new Date().toISOString();

  const handleSaveDoc = async () => {
    if (!isDirty || saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      if (isCustomWiki && wikiPage && onSaveWikiPage) {
        await onSaveWikiPage(wikiPage, titleDraft.trim() || wikiPage.title, draft);
      } else if (rawMessage && onSaveDocText) {
        await onSaveDocText(rawMessage.id, draft);
      }
      setDocMode('preview');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyMarkdown = () => {
    navigator.clipboard
      ?.writeText(databaseMeta ? JSON.stringify(databaseMeta, null, 2) : draft || resolvedText)
      .catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleCopyWikiLink = () => {
    navigator.clipboard?.writeText(formatWikiLink(resolvedTitle)).catch(() => {});
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1500);
  };

  const insertLinePrefix = (prefix: string) => {
    const el = textareaRef.current;
    if (!el) {
      setDraft((d) => (d ? `${d}\n${prefix}` : prefix));
      return;
    }
    const start = el.selectionStart ?? draft.length;
    const lineStart = draft.lastIndexOf('\n', start - 1) + 1;
    const next = draft.slice(0, lineStart) + prefix + draft.slice(lineStart);
    setDraft(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + prefix.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const insertAtCursor = (snippet: string, cursorOffset?: number) => {
    const el = textareaRef.current;
    if (!el) {
      setDraft((d) => `${d}${snippet}`);
      return;
    }
    const start = el.selectionStart ?? draft.length;
    const end = el.selectionEnd ?? start;
    const next = draft.slice(0, start) + snippet + draft.slice(end);
    setDraft(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + (cursorOffset ?? snippet.length);
      el.setSelectionRange(pos, pos);
    });
  };

  const handleAddSubPageSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!wikiPage || !onCreateSubPage) return;
    const clean = childTitle.trim();
    if (!clean) return;
    const created = onCreateSubPage(clean, wikiPage.id);
    setChildTitle('');
    setAddingChild(false);
    onOpenWikiPage?.(created);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={resolvedTitle}
        onClick={(e) => e.stopPropagation()}
        className={`panel-enter w-full ${
          databaseMeta ? 'max-w-4xl' : 'max-w-xl'
        } h-full bg-[var(--bg-canvas)] border-l border-[var(--border-subtle)] shadow-2xl flex flex-col transition-all`}
      >
        {/* Header with Breadcrumbs + Preview/Write + Actions */}
        <div className="px-5 py-3 border-b border-[var(--border-subtle)] space-y-2 shrink-0">
          {breadcrumbs.length > 0 && onOpenWikiPage && (
            <nav
              aria-label="Wiki breadcrumbs"
              className="flex items-center gap-1 text-[11.5px] text-[var(--text-secondary)] overflow-x-auto no-scrollbar"
            >
              <span className="text-[var(--text-muted)] shrink-0">Wiki</span>
              {breadcrumbs.map((crumb, idx) => {
                const isLast = idx === breadcrumbs.length - 1;
                return (
                  <span key={crumb.id} className="inline-flex items-center gap-1 shrink-0 max-w-[180px]">
                    <ChevronRight className="h-3 w-3 text-[var(--text-muted)] shrink-0" />
                    {isLast ? (
                      <span className="text-[var(--text-primary)] font-medium truncate">
                        {crumb.title}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onOpenWikiPage(crumb)}
                        className="hover:text-[var(--accent-primary)] truncate transition-colors"
                      >
                        {crumb.title}
                      </button>
                    )}
                  </span>
                );
              })}
            </nav>
          )}

          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="h-8 w-8 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                {databaseMeta ? <Table2 className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
              </span>
              <div className="min-w-0">
                <h2 className="font-display text-sm sm:text-[15px] font-semibold text-[var(--text-primary)] truncate">
                  {resolvedTitle}
                </h2>
                <p className="text-[11px] text-[var(--text-muted)] dark:text-[var(--text-secondary)] truncate">
                  {authorLabel}
                  {wikiPage?.conversationTitle ? ` · ${wikiPage.conversationTitle}` : isCustomWiki ? ' · Wiki page' : ''}
                  {' · '}
                  <span className="tabular-nums">{formatTimeShort(createdAtIso)}</span>
                  {rawMessage?.edited ? ' · Edited' : ''}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {editableDoc && (
                <div className="inline-flex items-center p-0.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] mr-0.5">
                  <button
                    type="button"
                    onClick={() => setDocMode('preview')}
                    className={`h-7 px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                      docMode === 'preview'
                        ? 'bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-sm'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    Preview
                  </button>
                  <button
                    type="button"
                    onClick={() => setDocMode('write')}
                    className={`h-7 px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                      docMode === 'write'
                        ? 'bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-sm'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    Write
                  </button>
                </div>
              )}

              {wikiPage && (
                <button
                  type="button"
                  onClick={handleCopyWikiLink}
                  className="h-8 w-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] transition-colors"
                  title={`Copy link ${formatWikiLink(resolvedTitle)}`}
                  aria-label="Copy wiki link"
                >
                  {copiedLink ? <Check className="h-4 w-4 text-emerald-500" /> : <Link2 className="h-4 w-4" />}
                </button>
              )}

              {!databaseMeta && (
                <button
                  type="button"
                  onClick={handleCopyMarkdown}
                  className="h-8 w-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] transition-colors"
                  title="Copy Markdown"
                  aria-label="Copy Markdown"
                >
                  {copied ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
                </button>
              )}

              {rawMessage && onJumpToMessage && (
                <button
                  type="button"
                  onClick={() => {
                    onJumpToMessage(rawMessage.conversationId, rawMessage.id);
                    onClose();
                  }}
                  className="h-8 w-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] transition-colors"
                  title="Jump to message in chat"
                  aria-label="Jump to message in chat"
                >
                  <ArrowUpRight className="h-4 w-4" />
                </button>
              )}

              {isCustomWiki && wikiPage && onDeleteWikiPage && (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteWikiPage(wikiPage.id);
                    onClose();
                  }}
                  className="h-8 w-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                  title="Delete wiki page"
                  aria-label="Delete wiki page"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}

              <button
                type="button"
                onClick={onClose}
                className="h-8 w-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] transition-colors"
                aria-label="Close side peek"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto relay-scroll p-5 space-y-5">
          {/* Wiki Parent Selector */}
          {wikiPage && wikiIndex && onMovePage && (
            <div className="flex items-center gap-2 text-[12px] text-[var(--text-secondary)] pb-3 border-b border-[var(--border-subtle)]">
              <FolderTree className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
              <label htmlFor="side-peek-parent-select" className="shrink-0">
                Parent:
              </label>
              <select
                id="side-peek-parent-select"
                value={wikiPage.parentId || ''}
                onChange={(e) => onMovePage(wikiPage.id, e.target.value || null)}
                className="h-7 px-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)] max-w-[260px]"
              >
                <option value="">Root (top level)</option>
                {parentCandidates.map((cand) => (
                  <option key={cand.id} value={cand.id}>
                    {cand.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          {databaseMeta && rawMessage ? (
            <DatabaseCard
              database={databaseMeta}
              databaseId={rawMessage.id}
              editable
              expanded
              members={members}
              currentUserId={currentUserId}
              selectedRowId={selectedRowId}
              onSelectRowDetail={setSelectedRowId}
              onChange={(nextDb) => onUpdateDatabase(rawMessage.id, nextDb)}
            />
          ) : docMode === 'write' && editableDoc ? (
            <div className="space-y-3 flex flex-col">
              {isCustomWiki && (
                <input
                  type="text"
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  placeholder="Page title"
                  className="w-full font-display text-lg font-semibold text-[var(--text-primary)] bg-transparent border-b border-[var(--border-subtle)] focus:border-[var(--accent-primary)] pb-1.5 outline-none"
                />
              )}
              <div className="flex items-center gap-0.5 p-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-x-auto no-scrollbar shrink-0">
                <button
                  type="button"
                  onClick={() => insertLinePrefix('# ')}
                  className="h-7 px-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                  title="Heading 1"
                >
                  <Heading1 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => insertLinePrefix('## ')}
                  className="h-7 px-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                  title="Heading 2"
                >
                  <Heading2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => insertLinePrefix('- [ ] ')}
                  className="h-7 px-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                  title="To-do item"
                >
                  <CheckSquare className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => insertLinePrefix('- ')}
                  className="h-7 px-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                  title="Bullet item"
                >
                  <List className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => insertLinePrefix('> ')}
                  className="h-7 px-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                  title="Toggle block"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => insertLinePrefix('! ')}
                  className="h-7 px-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                  title="Callout box"
                >
                  <Info className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => insertAtCursor('[[]]', 2)}
                  className="h-7 px-2 rounded-lg text-[var(--accent-primary)] hover:bg-[var(--accent-soft)] inline-flex items-center gap-1 text-[11px] font-medium whitespace-nowrap"
                  title="Insert page link ([[Page Title]])"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  <span>Link</span>
                </button>
                <button
                  type="button"
                  onClick={() => insertLinePrefix('```\n\n```')}
                  className="h-7 px-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                  title="Code block"
                >
                  <Code2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => insertLinePrefix('\n---\n')}
                  className="h-7 px-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                  title="Divider"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
              </div>

              <textarea
                ref={textareaRef}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault();
                    handleSaveDoc();
                  }
                }}
                placeholder="Write Markdown content blocks… Link pages with [[Page Title]]."
                className="min-h-[280px] w-full p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[14px] font-mono leading-relaxed text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)] resize-y relay-scroll"
              />

              {saveError && <p className="text-xs font-medium text-rose-500">{saveError}</p>}

              <div className="flex items-center justify-between gap-2 pt-1 shrink-0">
                <span className="text-[11px] text-[var(--text-muted)]">
                  {isDirty ? 'Unsaved changes · Cmd/Ctrl+Enter to save' : 'Up to date'}
                </span>
                <div className="flex items-center gap-2">
                  {isDirty && (
                    <button
                      type="button"
                      onClick={() => {
                        setDraft(resolvedText);
                        setTitleDraft(resolvedTitle);
                      }}
                      className="h-8 px-3 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
                    >
                      Revert
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!isDirty || saving}
                    onClick={handleSaveDoc}
                    className="h-8 px-4 rounded-lg bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] text-xs font-semibold hover:opacity-90 disabled:opacity-45 transition-opacity"
                  >
                    {saving ? 'Saving...' : 'Save changes'}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {resolvedText.trim().length > 0 ? (
                <NotionBlockRenderer
                  text={resolvedText}
                  resolvedTitles={wikiIndex?.resolvedTitles}
                  resolvedIds={wikiIndex?.resolvedIds}
                  onNavigateWikiLink={onNavigateWikiLink}
                  onToggleChecklist={
                    rawMessage
                      ? (lineIdx, checked) => {
                          const nextText = toggleChecklistLine(resolvedText, lineIdx, checked);
                          if (nextText !== resolvedText) {
                            setDraft(nextText);
                            onToggleChecklist(rawMessage.id, nextText);
                          }
                        }
                      : isCustomWiki && wikiPage && onSaveWikiPage
                      ? (lineIdx, checked) => {
                          const nextText = toggleChecklistLine(resolvedText, lineIdx, checked);
                          if (nextText !== resolvedText) {
                            setDraft(nextText);
                            onSaveWikiPage(wikiPage, wikiPage.title, nextText);
                          }
                        }
                      : undefined
                  }
                />
              ) : (
                <button
                  type="button"
                  onClick={() => editableDoc && setDocMode('write')}
                  className="text-[13.5px] italic text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
                >
                  Empty page — click Write to add content and [[links]]…
                </button>
              )}
            </div>
          )}

          {/* Sub-pages Section */}
          {wikiPage && wikiIndex && onOpenWikiPage && onCreateSubPage && (
            <section className="pt-5 border-t border-[var(--border-subtle)] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[11.5px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                  Sub-pages{' '}
                  <span className="font-mono tabular-nums font-normal text-[var(--text-muted)]">
                    {childPages.length}
                  </span>
                </h3>
                <button
                  type="button"
                  onClick={() => setAddingChild((v) => !v)}
                  className="text-[12px] font-medium text-[var(--accent-primary)] inline-flex items-center gap-1 hover:opacity-80 transition-opacity"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add sub-page</span>
                </button>
              </div>

              {addingChild && (
                <form onSubmit={handleAddSubPageSubmit} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    autoFocus
                    value={childTitle}
                    onChange={(e) => setChildTitle(e.target.value)}
                    placeholder="Sub-page title"
                    className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!childTitle.trim()}
                    className="h-8 px-3 rounded-lg bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] text-xs font-semibold disabled:opacity-40 whitespace-nowrap"
                  >
                    Create
                  </button>
                </form>
              )}

              {childPages.length === 0 && !addingChild ? (
                <p className="text-[12.5px] text-[var(--text-muted)]">No sub-pages yet.</p>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)]/70">
                  {childPages.map((child) => (
                    <button
                      key={child.id}
                      type="button"
                      onClick={() => onOpenWikiPage(child)}
                      className="w-full py-2 flex items-center justify-between gap-2 text-left hover:text-[var(--accent-primary)] transition-colors"
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <FileText className="h-3.5 w-3.5 text-[var(--text-secondary)] shrink-0" />
                        <span className="text-[13.5px] font-medium truncate">{child.title}</span>
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Backlinks Section */}
          {wikiPage && wikiIndex && (
            <section className="pt-5 border-t border-[var(--border-subtle)] space-y-2.5">
              <div className="flex items-center gap-1.5">
                <Link2 className="h-3.5 w-3.5 text-[var(--accent-primary)] shrink-0" />
                <h3 className="text-[11.5px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                  Backlinks{' '}
                  <span className="font-mono tabular-nums font-normal text-[var(--text-muted)]">
                    {backlinks.length}
                  </span>
                </h3>
              </div>

              {backlinks.length === 0 ? (
                <p className="text-[12.5px] text-[var(--text-muted)]">
                  Nothing links here yet. Mention{' '}
                  <code className="font-mono text-[var(--text-secondary)]">
                    {formatWikiLink(resolvedTitle)}
                  </code>{' '}
                  in any chat or page.
                </p>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)]/70">
                  {backlinks.map((ref) => {
                    const targetPage = wikiIndex.pagesById.get(ref.sourceId);
                    return (
                      <button
                        key={ref.sourceId}
                        type="button"
                        onClick={() => {
                          if (targetPage && onOpenWikiPage) {
                            onOpenWikiPage(targetPage);
                          } else if (ref.conversationId && ref.messageId && onJumpToMessage) {
                            onJumpToMessage(ref.conversationId, ref.messageId);
                            onClose();
                          }
                        }}
                        className="w-full py-2.5 text-left hover:bg-[var(--bg-surface)] -mx-2 px-2 rounded-lg transition-colors space-y-0.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 min-w-0 text-[13px] font-medium text-[var(--text-primary)]">
                            <FileText className="h-3.5 w-3.5 text-[var(--accent-primary)] shrink-0" />
                            <span className="truncate">{ref.sourceTitle}</span>
                          </span>
                          <span className="text-[11px] text-[var(--text-muted)] shrink-0 tabular-nums">
                            {ref.conversationTitle || 'Wiki'} · {formatTimeShort(ref.createdAt)}
                          </span>
                        </div>
                        <p className="text-[12px] text-[var(--text-secondary)] line-clamp-2 break-words pl-5">
                          {ref.snippet}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      </aside>
    </div>
  );
}
