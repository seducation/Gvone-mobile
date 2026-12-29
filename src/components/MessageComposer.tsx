import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import {
  ArrowUp,
  BarChart3,
  Bold,
  CalendarClock,
  Camera,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Clock,
  Code2,
  FileText,
  Heading1,
  Heading2,
  Info,
  KeyRound,
  Link2,
  List,
  ListOrdered,
  Loader2,
  Mic,
  Minus,
  Paperclip,
  Phone,
  Plus,
  ShieldCheck,
  Smile,
  Table2,
  Trash2,
  Video,
  Wrench,
} from 'lucide-react';
import { formatDuration } from '../lib/appwriteConfig';
import { DOC_TEMPLATES } from '../lib/productivity';
import { detectWikiLinkQuery } from '../lib/wikiLinks';
import { EmojiPicker } from './EmojiPicker';

export type ComposerMode = 'default' | 'keep' | 'ephemeral';
export type ComposerEntryKind = 'subject' | 'content';

export interface WikiLinkOption {
  id: string;
  title: string;
  subtitle?: string;
}

interface MessageComposerProps {
  draft: string;
  onDraftChange: (value: string) => void;
  onSubmit: () => void;
  onKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  placeholder?: string;
  uploading?: boolean;
  recording?: boolean;
  recordSeconds?: number;
  emojiOpen: boolean;
  onToggleEmoji: () => void;
  onCloseEmoji: () => void;
  onAttachFile: () => void;
  onStartRecording: () => void;
  onStopRecording: (cancel: boolean) => void;
  onOpenSnapCamera?: () => void;
  isBot?: boolean;
  isMcpBot?: boolean;
  isRss?: boolean;
  composerMode: ComposerMode;
  onComposerModeChange: (mode: ComposerMode) => void;
  entryKind?: ComposerEntryKind;
  onEntryKindChange?: (kind: ComposerEntryKind) => void;
  hasAttachedSubject?: boolean;
  deleteAfterViewing?: boolean;
  onOpenBotSettings?: () => void;
  onRefreshMcpTools?: () => void;
  onOpenPollModal?: () => void;
  onOpenDatabaseModal?: () => void;
  onOpenScheduleModal?: (draftText: string) => void;
  scheduledCount?: number;
  onStartCall?: (callType: 'audio' | 'video') => void;
  callBusy?: boolean;
  wikiLinkOptions?: WikiLinkOption[];
}

const MODE_LABELS: Record<ComposerMode, string> = {
  default: 'Default',
  keep: 'Keep',
  ephemeral: 'Ephemeral',
};

interface SlashCommand {
  id: string;
  label: string;
  hint: string;
  insert: string;
  action?: 'database';
}

const SLASH_COMMANDS: SlashCommand[] = [
  { id: 'h1', label: 'Heading 1', hint: 'Large section title', insert: '# ' },
  { id: 'h2', label: 'Heading 2', hint: 'Medium heading', insert: '## ' },
  { id: 'todo', label: 'To-do checklist', hint: 'Interactive checkbox item', insert: '- [ ] ' },
  { id: 'bullet', label: 'Bullet list', hint: 'Simple unordered list', insert: '- ' },
  { id: 'number', label: 'Numbered list', hint: 'Ordered list item', insert: '1. ' },
  { id: 'toggle', label: 'Toggle list', hint: 'Collapsible section (> title)', insert: '> Toggle title\n  Hidden details' },
  { id: 'callout', label: 'Callout box', hint: 'Highlighted note (! text)', insert: '! ' },
  { id: 'code', label: 'Code block', hint: 'Multi-line snippet with copy', insert: '```\n\n```' },
  { id: 'divider', label: 'Divider', hint: 'Horizontal hairline rule', insert: '\n---\n' },
  { id: 'database', label: 'Database table', hint: 'Shared editable chat table', insert: '', action: 'database' },
  ...DOC_TEMPLATES.map((tpl) => ({
    id: tpl.id,
    label: tpl.label,
    hint: `Template · ${tpl.description}`,
    insert: tpl.content,
  })),
];

export function MessageComposer({
  draft,
  onDraftChange,
  onSubmit,
  onKeyDown,
  textareaRef,
  placeholder,
  uploading = false,
  recording = false,
  recordSeconds = 0,
  emojiOpen,
  onToggleEmoji,
  onCloseEmoji,
  onAttachFile,
  onStartRecording,
  onStopRecording,
  onOpenSnapCamera,
  isBot = false,
  isMcpBot = false,
  isRss = false,
  composerMode,
  onComposerModeChange,
  entryKind: entryKindProp,
  onEntryKindChange,
  hasAttachedSubject = false,
  deleteAfterViewing = true,
  onOpenBotSettings,
  onRefreshMcpTools,
  onOpenPollModal,
  onOpenDatabaseModal,
  onOpenScheduleModal,
  scheduledCount = 0,
  onStartCall,
  callBusy = false,
  wikiLinkOptions = [],
}: MessageComposerProps) {
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [mediaMenuOpen, setMediaMenuOpen] = useState(false);
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [slashDismissed, setSlashDismissed] = useState(false);
  const [cursorPos, setCursorPos] = useState(0);
  const [wikiActiveIdx, setWikiActiveIdx] = useState(0);
  const [wikiDismissedAt, setWikiDismissedAt] = useState<number | null>(null);
  const [internalEntryKind, setInternalEntryKind] = useState<ComposerEntryKind>('subject');

  const plusContainerRef = useRef<HTMLDivElement>(null);
  const modeContainerRef = useRef<HTMLDivElement>(null);
  const mediaContainerRef = useRef<HTMLDivElement>(null);
  const templateContainerRef = useRef<HTMLDivElement>(null);

  const entryKind: ComposerEntryKind = entryKindProp ?? internalEntryKind;
  const setEntryKind = (next: ComposerEntryKind) => {
    setInternalEntryKind(next);
    if (typeof onEntryKindChange === 'function') {
      onEntryKindChange(next);
    }
  };

  const isContentMode = entryKind === 'content' && !isBot && !isRss;
  const canSend = (draft.trim().length > 0 || (!isBot && !isRss && hasAttachedSubject)) && !uploading;

  // Detect active Notion-style "/" command on the current last line in Content mode
  const lastLine = draft.split('\n').pop() || '';
  const showSlashMenu =
    isContentMode &&
    !slashDismissed &&
    /^\/[a-z0-9-]*$/i.test(lastLine.trimStart()) &&
    lastLine.trimStart().length <= 16;

  const slashQuery = showSlashMenu ? lastLine.trimStart().slice(1).toLowerCase() : '';
  const filteredSlashCommands = showSlashMenu
    ? SLASH_COMMANDS.filter(
        (cmd) =>
          (cmd.action !== 'database' || Boolean(onOpenDatabaseModal)) &&
          (!slashQuery ||
            cmd.label.toLowerCase().includes(slashQuery) ||
            cmd.id.includes(slashQuery))
      )
    : [];

  const wikiQuery = detectWikiLinkQuery(draft, cursorPos);
  const showWikiMenu = Boolean(
    isFocused &&
      !recording &&
      wikiQuery &&
      wikiDismissedAt !== wikiQuery.start
  );
  const wikiQLower = (wikiQuery?.query || '').trim().toLowerCase();
  const matchedWikiPages = showWikiMenu
    ? wikiLinkOptions
        .filter((opt) => !wikiQLower || opt.title.toLowerCase().includes(wikiQLower))
        .slice(0, 6)
    : [];
  const exactWikiMatch =
    wikiQLower.length > 0 &&
    wikiLinkOptions.some((opt) => opt.title.trim().toLowerCase() === wikiQLower);
  const wikiSuggestions: { key: string; title: string; subtitle?: string; isNew?: boolean }[] =
    showWikiMenu
      ? [
          ...matchedWikiPages.map((opt) => ({
            key: opt.id,
            title: opt.title,
            subtitle: opt.subtitle,
          })),
          ...(wikiQLower && !exactWikiMatch
            ? [
                {
                  key: '__new__',
                  title: wikiQuery!.query.trim(),
                  subtitle: 'Create new page link',
                  isNew: true,
                },
              ]
            : []),
        ]
      : [];

  useEffect(() => {
    setWikiActiveIdx(0);
  }, [wikiQuery?.query, wikiQuery?.start]);

  const insertWikiLink = (title: string) => {
    if (!wikiQuery) return;
    const inserted = `[[${title.trim()}]] `;
    const nextDraft =
      draft.slice(0, wikiQuery.start) + inserted + draft.slice(wikiQuery.end);
    const nextCursor = wikiQuery.start + inserted.length;
    onDraftChange(nextDraft);
    setCursorPos(nextCursor);
    setWikiDismissedAt(null);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(nextCursor, nextCursor);
      }
    });
  };

  useEffect(() => {
    if (!lastLine.includes('/')) {
      setSlashDismissed(false);
    }
  }, [lastLine]);

  // Close popovers on outside click or Escape
  useEffect(() => {
    if (!plusMenuOpen && !modeMenuOpen && !mediaMenuOpen && !templateMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (plusMenuOpen && plusContainerRef.current && !plusContainerRef.current.contains(target)) {
        setPlusMenuOpen(false);
      }
      if (modeMenuOpen && modeContainerRef.current && !modeContainerRef.current.contains(target)) {
        setModeMenuOpen(false);
      }
      if (mediaMenuOpen && mediaContainerRef.current && !mediaContainerRef.current.contains(target)) {
        setMediaMenuOpen(false);
      }
      if (templateMenuOpen && templateContainerRef.current && !templateContainerRef.current.contains(target)) {
        setTemplateMenuOpen(false);
      }
    };
    const handleEscape = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPlusMenuOpen(false);
        setModeMenuOpen(false);
        setMediaMenuOpen(false);
        setTemplateMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [plusMenuOpen, modeMenuOpen, mediaMenuOpen, templateMenuOpen]);

  const applyLinePrefix = (prefix: string) => {
    const el = textareaRef.current;
    if (!el) {
      onDraftChange(draft ? `${draft}\n${prefix}` : prefix);
      return;
    }
    const start = el.selectionStart ?? draft.length;
    const lineStart = draft.lastIndexOf('\n', start - 1) + 1;
    const before = draft.slice(0, lineStart);
    const after = draft.slice(lineStart);
    const next = after.startsWith(prefix) ? before + after.slice(prefix.length) : before + prefix + after;
    onDraftChange(next);
    requestAnimationFrame(() => {
      el.focus();
      const offset = after.startsWith(prefix) ? -prefix.length : prefix.length;
      const pos = Math.max(lineStart, start + offset);
      el.setSelectionRange(pos, pos);
    });
  };

  const wrapSelection = (marker: string, fallbackText: string) => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart ?? draft.length;
    const end = el.selectionEnd ?? start;
    const selected = draft.slice(start, end) || fallbackText;
    const inserted = `${marker}${selected}${marker}`;
    const next = draft.slice(0, start) + inserted + draft.slice(end);
    onDraftChange(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + marker.length, start + marker.length + selected.length);
    });
  };

  const handleSelectSlashCommand = (cmd: SlashCommand) => {
    const lines = draft.split('\n');
    lines.pop();
    const prefix = lines.length > 0 ? `${lines.join('\n')}\n` : '';
    if (cmd.action === 'database') {
      onDraftChange(prefix.trimEnd());
      setSlashDismissed(true);
      onOpenDatabaseModal?.();
      return;
    }
    const next = `${prefix}${cmd.insert}`;
    onDraftChange(next);
    setSlashDismissed(false);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(next.length, next.length);
      }
    });
  };

  const handleComposerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (showWikiMenu && wikiSuggestions.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setWikiActiveIdx((i) => (i + 1) % wikiSuggestions.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setWikiActiveIdx((i) => (i - 1 + wikiSuggestions.length) % wikiSuggestions.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const chosen = wikiSuggestions[wikiActiveIdx % wikiSuggestions.length];
        if (chosen) insertWikiLink(chosen.title);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setWikiDismissedAt(wikiQuery ? wikiQuery.start : null);
        return;
      }
    }
    if (showSlashMenu && e.key === 'Escape') {
      e.preventDefault();
      setSlashDismissed(true);
      return;
    }
    onKeyDown(e);
  };

  const showIdleCaret = !isFocused && draft.length === 0 && !recording;
  const resolvedPlaceholder =
    placeholder ||
    (isContentMode
      ? 'Write content blocks… Type / for commands, # heading, - [ ] checklist'
      : 'Write a message…');

  return (
    <div className="relative px-2.5 sm:px-4 pt-1 pb-[max(0.625rem,env(safe-area-inset-bottom,0px))] bg-transparent pointer-events-none shrink-0">
      {emojiOpen && (
        <div className="pointer-events-auto absolute bottom-full left-3 sm:left-4 mb-2 z-30">
          <EmojiPicker
            onSelect={(emoji) => {
              onDraftChange(draft + emoji);
              textareaRef.current?.focus();
            }}
            onClose={onCloseEmoji}
          />
        </div>
      )}

      {/* Notion-style "/" Slash Command Popover in Content Mode */}
      {showSlashMenu && filteredSlashCommands.length > 0 && (
        <div
          role="menu"
          aria-label="Block commands"
          className="pointer-events-auto panel-enter absolute bottom-full left-3 sm:left-4 mb-2 z-30 w-64 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[0_14px_34px_rgba(0,0,0,0.35)] py-1.5 overflow-hidden"
        >
          <div className="px-3 py-1 text-[11px] font-medium text-[var(--text-muted)]">
            Basic blocks
          </div>
          {filteredSlashCommands.map((cmd) => (
            <button
              key={cmd.id}
              type="button"
              role="menuitem"
              onClick={() => handleSelectSlashCommand(cmd)}
              className="w-full px-3 py-2 text-left hover:bg-[var(--bg-elevated)] transition-colors flex flex-col"
            >
              <span className="text-[13px] font-medium text-[var(--text-primary)]">{cmd.label}</span>
              <span className="text-[11px] text-[var(--text-secondary)]">{cmd.hint}</span>
            </button>
          ))}
        </div>
      )}

      {/* [[ Wiki Page Link Autocomplete Popover */}
      {showWikiMenu && wikiSuggestions.length > 0 && (
        <div
          role="listbox"
          aria-label="Link to wiki page"
          className="pointer-events-auto panel-enter absolute bottom-full left-3 sm:left-4 right-3 sm:right-auto sm:min-w-[272px] sm:max-w-[360px] mb-2 z-30 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[0_14px_34px_rgba(0,0,0,0.35)] py-1.5 overflow-hidden"
        >
          <div className="px-3 py-1 text-[11px] font-medium text-[var(--text-muted)]">
            Link to page
          </div>
          {wikiSuggestions.map((item, idx) => {
            const active = idx === wikiActiveIdx % wikiSuggestions.length;
            return (
              <button
                key={item.key}
                type="button"
                role="option"
                aria-selected={active}
                onMouseDown={(e) => {
                  e.preventDefault();
                  insertWikiLink(item.title);
                }}
                onMouseEnter={() => setWikiActiveIdx(idx)}
                className={`w-full px-3 py-2 flex items-center gap-2.5 text-left transition-colors ${
                  active
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                    : 'text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
                }`}
              >
                {item.isNew ? (
                  <Plus className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <FileText className="h-3.5 w-3.5 shrink-0 opacity-80" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-medium truncate">
                    {item.isNew ? `Link "${item.title}"` : item.title}
                  </div>
                  {item.subtitle && (
                    <div className="text-[11px] text-[var(--text-secondary)] truncate">
                      {item.subtitle}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      <div className="pointer-events-auto w-full rounded-[24px] bg-[var(--bg-canvas)]/90 dark:bg-[var(--bg-surface)]/92 backdrop-blur-xl border border-black/[0.1] dark:border-white/[0.12] focus-within:border-[#3B82F6]/60 dark:focus-within:border-white/25 transition-colors px-2.5 sm:px-3.5 pt-2.5 pb-2 shadow-[0_6px_24px_rgba(0,0,0,0.08)]">
        {recording ? (
          <div className="flex items-center justify-between gap-3 py-0.5 min-h-[48px]">
            <button
              type="button"
              onClick={() => onStopRecording(true)}
              className="h-8 w-8 rounded-full bg-[var(--bg-elevated)] flex items-center justify-center text-rose-500 transition-colors active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]/60"
              title="Discard recording"
              aria-label="Discard recording"
            >
              <Trash2 className="h-4 w-4" strokeWidth={1.85} />
            </button>

            <div className="flex items-center gap-2 text-[13px] font-mono tabular-nums text-[var(--text-primary)]">
              <span className="h-2 w-2 rounded-full bg-rose-500" />
              <span>Recording {formatDuration(recordSeconds)}</span>
            </div>

            <button
              type="button"
              onClick={() => onStopRecording(false)}
              className="h-8 w-8 rounded-full bg-[var(--text-primary)] text-[var(--bg-canvas)] flex items-center justify-center transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]/60"
              title="Send voice message"
              aria-label="Send voice message"
            >
              <ArrowUp className="h-4 w-4" strokeWidth={2.2} />
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            {/* Compact Notion block formatting bar when Content mode is active */}
            {isContentMode && (
              <div className="flex items-center gap-0.5 pb-1 border-b border-[var(--border-subtle)] overflow-x-auto no-scrollbar">
                <button
                  type="button"
                  onClick={() => applyLinePrefix('# ')}
                  className="h-7 px-2 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] inline-flex items-center gap-1 text-[11.5px] font-medium shrink-0"
                  title="Heading 1 (# )"
                  aria-label="Heading 1"
                >
                  <Heading1 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => applyLinePrefix('## ')}
                  className="h-7 px-2 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] inline-flex items-center gap-1 text-[11.5px] font-medium shrink-0"
                  title="Heading 2 (## )"
                  aria-label="Heading 2"
                >
                  <Heading2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => applyLinePrefix('- ')}
                  className="h-7 px-2 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] inline-flex items-center gap-1 text-[11.5px] shrink-0"
                  title="Bullet list (- )"
                  aria-label="Bullet list"
                >
                  <List className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => applyLinePrefix('1. ')}
                  className="h-7 px-2 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] inline-flex items-center gap-1 text-[11.5px] shrink-0"
                  title="Numbered list (1. )"
                  aria-label="Numbered list"
                >
                  <ListOrdered className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => applyLinePrefix('- [ ] ')}
                  className="h-7 px-2 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] inline-flex items-center gap-1 text-[11.5px] shrink-0"
                  title="To-do checklist (- [ ] )"
                  aria-label="To-do checklist"
                >
                  <CheckSquare className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => applyLinePrefix('> ')}
                  className="h-7 px-2 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] inline-flex items-center gap-1 text-[11.5px] shrink-0"
                  title="Toggle list (> Title, then indented lines)"
                  aria-label="Toggle list"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => applyLinePrefix('! ')}
                  className="h-7 px-2 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] inline-flex items-center gap-1 text-[11.5px] shrink-0"
                  title="Callout box (! Note)"
                  aria-label="Callout box"
                >
                  <Info className="h-3.5 w-3.5" />
                </button>
                <span className="h-4 w-px bg-[var(--border-subtle)] mx-1 shrink-0" aria-hidden="true" />
                <button
                  type="button"
                  onClick={() => wrapSelection('**', 'bold')}
                  className="h-7 px-2 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] inline-flex items-center text-[11.5px] shrink-0"
                  title="Bold (**text**)"
                  aria-label="Bold"
                >
                  <Bold className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => wrapSelection('`', 'code')}
                  className="h-7 px-2 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] inline-flex items-center text-[11.5px] shrink-0"
                  title="Inline code (`code`)"
                  aria-label="Inline code"
                >
                  <Code2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => applyLinePrefix('---\n')}
                  className="h-7 px-2 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] inline-flex items-center text-[11.5px] shrink-0"
                  title="Divider (---)"
                  aria-label="Divider"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const el = textareaRef.current;
                    const start = el?.selectionStart ?? draft.length;
                    const end = el?.selectionEnd ?? start;
                    const next = draft.slice(0, start) + '[[' + draft.slice(end);
                    const nextPos = start + 2;
                    onDraftChange(next);
                    setCursorPos(nextPos);
                    setWikiDismissedAt(null);
                    setIsFocused(true);
                    requestAnimationFrame(() => {
                      if (el) {
                        el.focus();
                        el.setSelectionRange(nextPos, nextPos);
                      }
                    });
                  }}
                  className="h-7 px-2 rounded-md text-[var(--accent-primary)] hover:bg-[var(--accent-soft)] inline-flex items-center gap-1 text-[11.5px] font-medium shrink-0"
                  title="Link page ([[Page Title]])"
                  aria-label="Insert page link"
                >
                  <Link2 className="h-3.5 w-3.5" />
                </button>
                <span className="h-4 w-px bg-[var(--border-subtle)] mx-1 shrink-0" aria-hidden="true" />
                <div ref={templateContainerRef} className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => setTemplateMenuOpen((v) => !v)}
                    className="h-7 px-2 rounded-md text-[var(--accent-primary)] hover:bg-[var(--accent-soft)] inline-flex items-center gap-1 text-[11.5px] font-medium whitespace-nowrap transition-colors"
                    title="Insert document template"
                    aria-expanded={templateMenuOpen}
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span>Templates</span>
                  </button>
                  {templateMenuOpen && (
                    <div
                      role="menu"
                      className="panel-enter absolute bottom-full left-0 mb-2 z-40 w-64 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-xl py-1.5 overflow-hidden"
                    >
                      <div className="px-3 py-1 text-[11px] font-medium text-[var(--text-muted)]">
                        Ready-made templates
                      </div>
                      {DOC_TEMPLATES.map((tpl) => (
                        <button
                          key={tpl.id}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            onDraftChange(tpl.content);
                            onComposerModeChange('keep');
                            setTemplateMenuOpen(false);
                            requestAnimationFrame(() => textareaRef.current?.focus());
                          }}
                          className="w-full px-3 py-2 text-left hover:bg-[var(--bg-elevated)] transition-colors flex flex-col"
                        >
                          <span className="text-[12.5px] font-medium text-[var(--text-primary)]">{tpl.label}</span>
                          <span className="text-[11px] text-[var(--text-secondary)] truncate">{tpl.description}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <span className="ml-auto pl-2 text-[11px] text-[var(--text-muted)] whitespace-nowrap shrink-0 hidden sm:inline">
                  Type / for blocks
                </span>
              </div>
            )}

            {/* Top Section: Multi-line Text Area */}
            <div className="relative flex items-start min-h-[26px]">
              {showIdleCaret && (
                <span
                  aria-hidden="true"
                  className="composer-caret pointer-events-none absolute left-0 top-[2px] h-[16px] w-[1.5px] rounded-full bg-[#3B82F6]"
                />
              )}
              <textarea
                ref={textareaRef}
                rows={isContentMode ? 2 : 1}
                value={draft}
                onChange={(e) => {
                  onDraftChange(e.target.value);
                  setCursorPos(e.target.selectionStart ?? e.target.value.length);
                  if (wikiDismissedAt !== null && !e.target.value.includes('[[')) {
                    setWikiDismissedAt(null);
                  }
                }}
                onClick={(e) => setCursorPos(e.currentTarget.selectionStart ?? draft.length)}
                onKeyUp={(e) => setCursorPos(e.currentTarget.selectionStart ?? draft.length)}
                onKeyDown={handleComposerKeyDown}
                onFocus={(e) => {
                  setIsFocused(true);
                  setCursorPos(e.currentTarget.selectionStart ?? draft.length);
                }}
                onBlur={() => setIsFocused(false)}
                placeholder={resolvedPlaceholder}
                className={`w-full min-h-[26px] resize-none bg-transparent pl-[4px] text-[14px] leading-[1.45] text-[var(--text-primary)] placeholder-[var(--text-muted)] caret-[#3B82F6] outline-none relay-scroll ${
                  isContentMode ? 'max-h-[220px] text-left' : 'max-h-[120px]'
                }`}
              />
            </div>

            {/* Bottom Toolbar */}
            <div className="flex items-center justify-between gap-2">
              {/* Left: Circular "+" button + Subject/Content Switcher */}
              <div className="flex items-center gap-2 min-w-0">
                <div ref={plusContainerRef} className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setModeMenuOpen(false);
                      setMediaMenuOpen(false);
                      onCloseEmoji();
                      setPlusMenuOpen((v) => !v);
                    }}
                    disabled={uploading}
                    className="h-8 w-8 rounded-full bg-[var(--bg-elevated)] text-[var(--text-primary)] flex items-center justify-center transition-colors active:scale-95 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]/60 shrink-0"
                    title="Add attachment or action"
                    aria-label="Add attachment or action"
                    aria-expanded={plusMenuOpen}
                    aria-haspopup="menu"
                  >
                    {uploading ? (
                      <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />
                    ) : (
                      <Plus
                        className={`h-4 w-4 transition-transform duration-150 ${
                          plusMenuOpen ? 'rotate-45' : ''
                        }`}
                        strokeWidth={2}
                      />
                    )}
                  </button>

                  {plusMenuOpen && (
                    <div
                      role="menu"
                      className="panel-enter absolute bottom-full left-0 mb-2.5 z-30 min-w-[214px] rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[0_12px_32px_rgba(0,0,0,0.28)] py-1.5 overflow-hidden"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setPlusMenuOpen(false);
                          onAttachFile();
                        }}
                        className="w-full px-3.5 py-2.5 text-left text-[13.5px] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] flex items-center gap-2.5 transition-colors whitespace-nowrap"
                      >
                        <Paperclip className="h-4 w-4 text-[var(--text-secondary)] shrink-0" strokeWidth={1.8} />
                        <span>Attach file or photo</span>
                      </button>
                      {onOpenSnapCamera && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setPlusMenuOpen(false);
                            onOpenSnapCamera();
                          }}
                          className="w-full px-3.5 py-2.5 text-left text-[13.5px] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] flex items-center gap-2.5 transition-colors whitespace-nowrap"
                        >
                          <Camera className="h-4 w-4 text-[var(--text-secondary)] shrink-0" strokeWidth={1.8} />
                          <span>Send Snap</span>
                        </button>
                      )}
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setPlusMenuOpen(false);
                          onToggleEmoji();
                        }}
                        className="w-full px-3.5 py-2.5 text-left text-[13.5px] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] flex items-center gap-2.5 transition-colors whitespace-nowrap"
                      >
                        <Smile className="h-4 w-4 text-[var(--text-secondary)] shrink-0" strokeWidth={1.8} />
                        <span>Insert emoji</span>
                      </button>
                      {!isBot && !isRss && onOpenPollModal && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setPlusMenuOpen(false);
                            onOpenPollModal();
                          }}
                          className="w-full px-3.5 py-2.5 text-left text-[13.5px] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] flex items-center gap-2.5 transition-colors whitespace-nowrap"
                        >
                          <BarChart3 className="h-4 w-4 text-[var(--text-secondary)] shrink-0" strokeWidth={1.8} />
                          <span>Create poll</span>
                        </button>
                      )}
                      {!isBot && !isRss && onOpenDatabaseModal && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setPlusMenuOpen(false);
                            onOpenDatabaseModal();
                          }}
                          className="w-full px-3.5 py-2.5 text-left text-[13.5px] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] flex items-center gap-2.5 transition-colors whitespace-nowrap"
                        >
                          <Table2 className="h-4 w-4 text-[var(--text-secondary)] shrink-0" strokeWidth={1.8} />
                          <span>Create database</span>
                        </button>
                      )}
                      {!isBot && !isRss && onOpenScheduleModal && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setPlusMenuOpen(false);
                            onOpenScheduleModal(draft);
                          }}
                          className="w-full px-3.5 py-2.5 text-left text-[13.5px] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] flex items-center justify-between gap-2.5 transition-colors whitespace-nowrap"
                        >
                          <span className="inline-flex items-center gap-2.5 min-w-0">
                            <CalendarClock className="h-4 w-4 text-[var(--text-secondary)] shrink-0" strokeWidth={1.8} />
                            <span>Schedule message</span>
                          </span>
                          {scheduledCount > 0 && (
                            <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--accent-soft)] text-[var(--accent-primary)] text-[10px] font-semibold tabular-nums flex items-center justify-center shrink-0">
                              {scheduledCount}
                            </span>
                          )}
                        </button>
                      )}
                      {isMcpBot && onRefreshMcpTools && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setPlusMenuOpen(false);
                            onRefreshMcpTools();
                          }}
                          className="w-full px-3.5 py-2.5 text-left text-[13.5px] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] flex items-center gap-2.5 transition-colors whitespace-nowrap"
                        >
                          <Wrench className="h-4 w-4 text-[var(--text-secondary)] shrink-0" strokeWidth={1.8} />
                          <span>Refresh MCP tools</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Subject | Content Squircle Segmented Switcher */}
                {!isBot && !isRss && (
                  <div
                    role="group"
                    aria-label="Message format"
                    className="inline-flex items-center p-[3px] rounded-[14px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shrink-0"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setEntryKind('subject');
                        textareaRef.current?.focus();
                      }}
                      aria-pressed={entryKind === 'subject'}
                      className={`h-7 px-2 sm:px-3 rounded-[11px] text-[11.5px] sm:text-[12px] font-medium transition-all duration-150 whitespace-nowrap shrink-0 ${
                        entryKind === 'subject'
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm ring-1 ring-black/[0.06] dark:ring-white/[0.08]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Subject
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEntryKind('content');
                        textareaRef.current?.focus();
                      }}
                      aria-pressed={entryKind === 'content'}
                      className={`h-7 px-2 sm:px-3 rounded-[11px] text-[11.5px] sm:text-[12px] font-medium transition-all duration-150 whitespace-nowrap shrink-0 ${
                        entryKind === 'content'
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm ring-1 ring-black/[0.06] dark:ring-white/[0.08]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Content
                    </button>
                  </div>
                )}
              </div>

              {/* Right: Mode + Call/Record menu + Send */}
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <div ref={modeContainerRef} className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setPlusMenuOpen(false);
                      setMediaMenuOpen(false);
                      setModeMenuOpen((v) => !v);
                    }}
                    className="h-8 px-2 rounded-full text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]/60"
                    aria-expanded={modeMenuOpen}
                    aria-haspopup="menu"
                    aria-label="Message mode"
                  >
                    <span>{MODE_LABELS[composerMode]}</span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 text-[var(--text-muted)] transition-transform duration-150 ${
                        modeMenuOpen ? 'rotate-180' : ''
                      }`}
                      strokeWidth={1.85}
                    />
                  </button>

                  {modeMenuOpen && (
                    <div
                      role="menu"
                      className="panel-enter absolute bottom-full right-0 mb-2.5 z-30 min-w-[216px] rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[0_12px_32px_rgba(0,0,0,0.28)] py-1.5 overflow-hidden"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          onComposerModeChange('default');
                          setModeMenuOpen(false);
                        }}
                        className="w-full px-3.5 py-2.5 text-left hover:bg-[var(--bg-elevated)] flex items-center justify-between gap-3 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-[13.5px] font-medium text-[var(--text-primary)]">
                            Default
                          </div>
                          <div className="text-[11.5px] text-[var(--text-muted)] truncate">
                            {isBot
                              ? 'Standard bot reply'
                              : isRss
                              ? 'Standard message'
                              : deleteAfterViewing
                              ? 'Follows chat (ephemeral)'
                              : 'Follows chat (kept)'}
                          </div>
                        </div>
                        {composerMode === 'default' && (
                          <Check className="h-4 w-4 text-[#3B82F6] shrink-0" strokeWidth={2.2} />
                        )}
                      </button>

                      {!isBot && !isRss && (
                        <>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              onComposerModeChange('keep');
                              setModeMenuOpen(false);
                            }}
                            className="w-full px-3.5 py-2.5 text-left hover:bg-[var(--bg-elevated)] flex items-center justify-between gap-3 transition-colors"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <ShieldCheck className="h-4 w-4 text-[var(--text-secondary)] shrink-0" strokeWidth={1.8} />
                              <div className="min-w-0">
                                <div className="text-[13.5px] font-medium text-[var(--text-primary)]">
                                  Keep
                                </div>
                                <div className="text-[11.5px] text-[var(--text-muted)] truncate">
                                  Save in chat history
                                </div>
                              </div>
                            </div>
                            {composerMode === 'keep' && (
                              <Check className="h-4 w-4 text-[#3B82F6] shrink-0" strokeWidth={2.2} />
                            )}
                          </button>

                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              onComposerModeChange('ephemeral');
                              setModeMenuOpen(false);
                            }}
                            className="w-full px-3.5 py-2.5 text-left hover:bg-[var(--bg-elevated)] flex items-center justify-between gap-3 transition-colors"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Clock className="h-4 w-4 text-[var(--text-secondary)] shrink-0" strokeWidth={1.8} />
                              <div className="min-w-0">
                                <div className="text-[13.5px] font-medium text-[var(--text-primary)]">
                                  Ephemeral
                                </div>
                                <div className="text-[11.5px] text-[var(--text-muted)] truncate">
                                  Delete after viewing
                                </div>
                              </div>
                            </div>
                            {composerMode === 'ephemeral' && (
                              <Check className="h-4 w-4 text-[#3B82F6] shrink-0" strokeWidth={2.2} />
                            )}
                          </button>
                        </>
                      )}

                      {isBot && onOpenBotSettings && (
                        <>
                          <div className="my-1 border-t border-[var(--border-subtle)]" />
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setModeMenuOpen(false);
                              onOpenBotSettings();
                            }}
                            className="w-full px-3.5 py-2 text-left text-[13px] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] flex items-center gap-2.5 transition-colors whitespace-nowrap"
                          >
                            <KeyRound className="h-3.5 w-3.5 text-[var(--text-secondary)] shrink-0" strokeWidth={1.8} />
                            <span>Configure model &amp; key</span>
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {!isBot && !isRss && onStartCall ? (
                  <div ref={mediaContainerRef} className="relative shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setPlusMenuOpen(false);
                        setModeMenuOpen(false);
                        onCloseEmoji();
                        setMediaMenuOpen((v) => !v);
                      }}
                      className="h-8 px-2 rounded-full bg-[var(--bg-elevated)] text-[var(--text-primary)] inline-flex items-center gap-1 transition-colors active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]/60 shrink-0"
                      title="Call or record voice"
                      aria-label="Call or record voice"
                      aria-expanded={mediaMenuOpen}
                      aria-haspopup="menu"
                    >
                      <Phone className="h-3.5 w-3.5" strokeWidth={1.85} />
                      <ChevronDown
                        className={`h-3 w-3 text-[var(--text-muted)] transition-transform duration-150 ${
                          mediaMenuOpen ? 'rotate-180' : ''
                        }`}
                        strokeWidth={1.9}
                      />
                    </button>

                    {mediaMenuOpen && (
                      <div
                        role="menu"
                        className="panel-enter absolute bottom-full right-0 mb-2.5 z-30 min-w-[208px] rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[0_12px_32px_rgba(0,0,0,0.28)] py-1.5 overflow-hidden"
                      >
                        <button
                          type="button"
                          role="menuitem"
                          disabled={callBusy}
                          onClick={() => {
                            setMediaMenuOpen(false);
                            onStartCall('audio');
                          }}
                          className="w-full px-3.5 py-2.5 text-left text-[13.5px] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-45 disabled:cursor-not-allowed flex items-center gap-2.5 transition-colors whitespace-nowrap"
                        >
                          <Phone className="h-4 w-4 text-[var(--text-secondary)] shrink-0" strokeWidth={1.8} />
                          <span>{callBusy ? 'Call in progress' : 'Voice call'}</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          disabled={callBusy}
                          onClick={() => {
                            setMediaMenuOpen(false);
                            onStartCall('video');
                          }}
                          className="w-full px-3.5 py-2.5 text-left text-[13.5px] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-45 disabled:cursor-not-allowed flex items-center gap-2.5 transition-colors whitespace-nowrap"
                        >
                          <Video className="h-4 w-4 text-[var(--text-secondary)] shrink-0" strokeWidth={1.8} />
                          <span>{callBusy ? 'Call in progress' : 'Video call'}</span>
                        </button>
                        <div className="my-1 border-t border-[var(--border-subtle)]" />
                        <button
                          type="button"
                          role="menuitem"
                          disabled={uploading}
                          onClick={() => {
                            setMediaMenuOpen(false);
                            onStartRecording();
                          }}
                          className="w-full px-3.5 py-2.5 text-left text-[13.5px] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-45 disabled:cursor-not-allowed flex items-center gap-2.5 transition-colors whitespace-nowrap"
                        >
                          <Mic className="h-4 w-4 text-[var(--text-secondary)] shrink-0" strokeWidth={1.8} />
                          <span>Record voice message</span>
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={onStartRecording}
                    disabled={uploading}
                    className="h-8 w-8 rounded-full bg-[var(--bg-elevated)] text-[var(--text-primary)] flex items-center justify-center transition-colors active:scale-95 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]/60 shrink-0"
                    title="Record voice message"
                    aria-label="Record voice message"
                  >
                    <Mic className="h-4 w-4" strokeWidth={1.85} />
                  </button>
                )}

                {/* Circular Send Button */}
                <button
                  type="button"
                  onClick={onSubmit}
                  disabled={!canSend}
                  className={`h-8 w-8 rounded-full flex items-center justify-center transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]/60 shrink-0 ${
                    canSend
                      ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)] cursor-pointer active:scale-95 hover:opacity-90'
                      : 'bg-[var(--bg-elevated)] text-[var(--text-muted)] cursor-not-allowed'
                  }`}
                  title="Send message"
                  aria-label="Send message"
                >
                  <ArrowUp className="h-4 w-4" strokeWidth={2.1} />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
