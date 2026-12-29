import { useMemo, useState, type FormEvent } from 'react';
import {
  BookOpen,
  ChevronRight,
  FileText,
  Link2,
  Plus,
  Search,
  X,
} from 'lucide-react';
import type { WikiIndex, WikiPageRecord, WikiTreeNode } from '../lib/wikiLinks';

interface WikiTreeDrawerProps {
  open: boolean;
  wikiIndex: WikiIndex;
  activePageId: string | null;
  onClose: () => void;
  onOpenPage: (page: WikiPageRecord) => void;
  onCreatePage: (title: string, parentId: string | null) => WikiPageRecord;
}

function collectMatchingIds(
  nodes: WikiTreeNode[],
  query: string,
  filterMode: 'all' | 'linked'
): Set<string> {
  const matched = new Set<string>();

  const visit = (node: WikiTreeNode): boolean => {
    const p = node.page;
    const textMatch =
      !query ||
      p.title.toLowerCase().includes(query) ||
      p.content.toLowerCase().includes(query) ||
      (p.conversationTitle || '').toLowerCase().includes(query);
    const linkMatch = filterMode === 'all' || p.backlinks.length > 0;
    const selfOk = textMatch && linkMatch;

    let anyChildOk = false;
    for (const child of node.children) {
      if (visit(child)) anyChildOk = true;
    }

    if (selfOk || anyChildOk) {
      matched.add(p.id);
      return true;
    }
    return false;
  };

  for (const root of nodes) visit(root);
  return matched;
}

export function WikiTreeDrawer({
  open,
  wikiIndex,
  activePageId,
  onClose,
  onOpenPage,
  onCreatePage,
}: WikiTreeDrawerProps) {
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'linked'>('all');
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());
  const [creatingParentId, setCreatingParentId] = useState<string | null | undefined>(undefined);
  const [newTitle, setNewTitle] = useState('');

  const trimmedQuery = search.trim().toLowerCase();

  const visibleIds = useMemo(
    () => collectMatchingIds(wikiIndex.tree, trimmedQuery, filterMode),
    [wikiIndex.tree, trimmedQuery, filterMode]
  );

  const totalPages = wikiIndex.pages.length;
  const linkedCount = useMemo(
    () => wikiIndex.pages.filter((p) => p.backlinks.length > 0).length,
    [wikiIndex.pages]
  );

  if (!open) return null;

  const toggleCollapse = (id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleStartCreate = (parentId: string | null) => {
    setCreatingParentId(parentId);
    setNewTitle('');
    if (parentId) {
      setCollapsedIds((prev) => {
        if (!prev.has(parentId)) return prev;
        const next = new Set(prev);
        next.delete(parentId);
        return next;
      });
    }
  };

  const handleCreateSubmit = (e: FormEvent) => {
    e.preventDefault();
    const clean = newTitle.trim();
    if (!clean) return;
    const parentId = creatingParentId === undefined ? null : creatingParentId;
    const created = onCreatePage(clean, parentId);
    setCreatingParentId(undefined);
    setNewTitle('');
    onOpenPage(created);
  };

  const parentLabel =
    creatingParentId && wikiIndex.pagesById.has(creatingParentId)
      ? wikiIndex.pagesById.get(creatingParentId)!.title
      : null;

  const renderNode = (node: WikiTreeNode) => {
    const { page, depth, children } = node;
    if (!visibleIds.has(page.id)) return null;

    const hasChildren = children.length > 0;
    const isExpanded = Boolean(trimmedQuery) || !collapsedIds.has(page.id);
    const isActive = activePageId === page.id;
    const backlinkTotal = page.backlinks.length;

    return (
      <div key={page.id}>
        <div
          className={`group flex items-center gap-1 pr-2 py-1.5 rounded-lg transition-colors ${
            isActive
              ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
              : 'hover:bg-[var(--bg-elevated)]/80 text-[var(--text-primary)]'
          }`}
          style={{ paddingLeft: 8 + Math.min(depth, 5) * 16 }}
        >
          <button
            type="button"
            onClick={() => hasChildren && toggleCollapse(page.id)}
            aria-label={hasChildren ? (isExpanded ? 'Collapse sub-pages' : 'Expand sub-pages') : undefined}
            aria-expanded={hasChildren ? isExpanded : undefined}
            className={`h-5 w-5 rounded flex items-center justify-center shrink-0 transition-colors ${
              hasChildren
                ? 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
                : 'opacity-0 pointer-events-none'
            }`}
          >
            <ChevronRight
              className={`h-3.5 w-3.5 transition-transform duration-150 ${
                isExpanded ? 'rotate-90' : ''
              }`}
              strokeWidth={1.85}
            />
          </button>

          <button
            type="button"
            onClick={() => onOpenPage(page)}
            className="flex-1 min-w-0 flex items-center gap-2 text-left py-0.5"
          >
            <FileText
              className={`h-3.5 w-3.5 shrink-0 ${
                isActive ? 'text-[var(--accent-primary)]' : 'text-[var(--text-secondary)]'
              }`}
              strokeWidth={1.75}
            />
            <span className="truncate text-[13px] font-medium leading-snug">
              {page.title}
            </span>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            {backlinkTotal > 0 && (
              <span
                title={`${backlinkTotal} backlink${backlinkTotal === 1 ? '' : 's'}`}
                className="inline-flex items-center gap-0.5 text-[11px] tabular-nums text-[var(--text-secondary)]"
              >
                <Link2 className="h-3 w-3" strokeWidth={1.75} />
                {backlinkTotal}
              </span>
            )}
            {hasChildren && !isExpanded && (
              <span className="text-[11px] tabular-nums text-[var(--text-muted)]">
                {children.length}
              </span>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleStartCreate(page.id);
              }}
              title={`Add sub-page under "${page.title}"`}
              aria-label={`Add sub-page under ${page.title}`}
              className="h-6 w-6 rounded-md flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          </div>
        </div>

        {hasChildren && isExpanded && (
          <div className="mt-0.5 space-y-0.5">
            {children.map((child) => renderNode(child))}
          </div>
        )}
      </div>
    );
  };

  const renderedRoots = wikiIndex.tree.map((node) => renderNode(node)).filter(Boolean);

  return (
    <aside
      aria-label="Wiki pages"
      className="panel-enter w-full sm:w-[340px] md:w-[332px] lg:w-[356px] h-full bg-[var(--bg-surface)] border-l border-[var(--border-subtle)] flex flex-col shrink-0 z-30 absolute md:relative right-0 top-0 bottom-0"
    >
      {/* Header */}
      <header className="px-4 h-[56px] border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <BookOpen className="h-4 w-4 text-[var(--accent-primary)] shrink-0" strokeWidth={1.85} />
          <h2 className="font-display text-sm font-semibold text-[var(--text-primary)] truncate">
            Wiki
          </h2>
          <span className="text-[11.5px] font-mono tabular-nums text-[var(--text-secondary)] shrink-0">
            {totalPages}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => handleStartCreate(null)}
            className="h-7.5 px-2.5 rounded-lg bg-[var(--accent-primary)] text-white dark:text-[var(--accent-primary-ink)] text-[11.5px] font-semibold inline-flex items-center gap-1 hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
            <span>New page</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors"
            aria-label="Close wiki drawer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Search & Filter */}
      <div className="px-3.5 py-2.5 border-b border-[var(--border-subtle)] space-y-2 shrink-0">
        <div className="flex items-center gap-2 px-2.5 h-8 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] focus-within:border-[var(--accent-primary)]/60">
          <Search className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter pages..."
            className="flex-1 min-w-0 bg-transparent text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              aria-label="Clear filter"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className={`px-2.5 py-1 rounded-md text-[11.5px] font-medium transition-colors whitespace-nowrap ${
              filterMode === 'all'
                ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            All <span className="font-mono tabular-nums opacity-75">{totalPages}</span>
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('linked')}
            className={`px-2.5 py-1 rounded-md text-[11.5px] font-medium transition-colors whitespace-nowrap ${
              filterMode === 'linked'
                ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Referenced <span className="font-mono tabular-nums opacity-75">{linkedCount}</span>
          </button>
        </div>
      </div>

      {/* Inline Create Page Form */}
      {creatingParentId !== undefined && (
        <form
          onSubmit={handleCreateSubmit}
          className="px-3.5 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 space-y-2 shrink-0"
        >
          <div className="flex items-center justify-between gap-2 text-[11.5px] text-[var(--text-secondary)]">
            <span className="truncate">
              {parentLabel ? `Sub-page inside ${parentLabel}` : 'New top-level page'}
            </span>
            <button
              type="button"
              onClick={() => {
                setCreatingParentId(undefined);
                setNewTitle('');
              }}
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] shrink-0"
            >
              Cancel
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              autoFocus
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Page title"
              className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] outline-none"
            />
            <button
              type="submit"
              disabled={!newTitle.trim()}
              className="h-8 px-3 rounded-lg bg-[var(--accent-primary)] text-white dark:text-[var(--accent-primary-ink)] text-xs font-semibold disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              Create
            </button>
          </div>
        </form>
      )}

      {/* Collapsible Tree */}
      <div className="flex-1 overflow-y-auto relay-scroll p-2.5">
        {totalPages === 0 ? (
          <div className="px-4 py-10 text-center space-y-3">
            <BookOpen className="h-6 w-6 mx-auto text-[var(--text-muted)]" strokeWidth={1.6} />
            <div className="space-y-1">
              <p className="text-[13px] font-medium text-[var(--text-primary)]">No wiki pages yet</p>
              <p className="text-[12px] text-[var(--text-secondary)] leading-relaxed">
                Start a chat note with <code className="font-mono"># Title</code>, link notes with{' '}
                <code className="font-mono">[[Page]]</code>, or create a page here.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleStartCreate(null)}
              className="px-3.5 py-1.5 rounded-lg bg-[var(--accent-primary)] text-white dark:text-[var(--accent-primary-ink)] text-xs font-semibold hover:opacity-90 transition-opacity"
            >
              Create first page
            </button>
          </div>
        ) : renderedRoots.length === 0 ? (
          <div className="px-4 py-8 text-center text-[12.5px] text-[var(--text-secondary)]">
            No pages match this filter.
          </div>
        ) : (
          <div className="space-y-0.5">{renderedRoots}</div>
        )}
      </div>

      {/* Subtle footer tip */}
      <div className="px-4 py-2.5 border-t border-[var(--border-subtle)] text-[11.5px] text-[var(--text-muted)] shrink-0">
        Type <code className="font-mono text-[var(--text-secondary)]">[[</code> in any chat to link a page
      </div>
    </aside>
  );
}
