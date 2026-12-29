import type { ChatConversation, ChatMessage } from '../types/chat';
import { extractDocTitle } from './productivity';

export interface WikiLinkToken {
  raw: string;
  targetTitle: string;
  targetId?: string;
  displayLabel: string;
  start: number;
  end: number;
}

export type WikiTextSegment =
  | { type: 'text'; value: string }
  | { type: 'link'; token: WikiLinkToken };

export interface CustomWikiPage {
  id: string; // raw id without prefix (prefixed as 'wiki:<id>' in index)
  title: string;
  content: string;
  parentId: string | null; // canonical page id ('wiki:...' | 'msg:...') or null
  conversationId?: string;
  authorId: string;
  authorName: string;
  createdAt: string;
  updatedAt: string;
}

export interface WikiStoreState {
  customPages: CustomWikiPage[];
  parentByPageId: Record<string, string | null>;
  promotedMessageIds: string[];
}

export interface WikiBacklinkRef {
  sourceId: string; // canonical page id ('msg:...' | 'wiki:...')
  sourceTitle: string;
  sourceType: 'message' | 'wiki';
  conversationId?: string;
  conversationTitle?: string;
  messageId?: string;
  authorName: string;
  snippet: string;
  createdAt: string;
}

export interface WikiPageRecord {
  id: string; // 'msg:<messageId>' or 'wiki:<pageId>'
  source: 'message' | 'wiki';
  title: string;
  content: string;
  excerpt: string;
  parentId: string | null;
  conversationId?: string;
  conversationTitle?: string;
  messageId?: string;
  authorId: string;
  authorName: string;
  createdAt: string;
  updatedAt: string;
  outgoingLinks: WikiLinkToken[];
  backlinks: WikiBacklinkRef[];
  childrenIds: string[];
  rawMessage?: ChatMessage;
}

export interface WikiTreeNode {
  page: WikiPageRecord;
  depth: number;
  children: WikiTreeNode[];
}

export interface WikiIndex {
  pages: WikiPageRecord[];
  pagesById: Map<string, WikiPageRecord>;
  pagesByTitle: Map<string, WikiPageRecord>;
  resolvedTitles: Set<string>;
  resolvedIds: Set<string>;
  backlinkCountsByMessageId: Map<string, number>;
  tree: WikiTreeNode[];
  autocompleteOptions: { id: string; title: string; subtitle?: string }[];
}

const STORAGE_PREFIX = 'relay_wiki_meta_v1:';

export function normalizeWikiTitle(title: string): string {
  return title.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function msgPageId(messageId: string): string {
  return `msg:${messageId}`;
}

export function wikiPageId(rawId: string): string {
  return rawId.startsWith('wiki:') ? rawId : `wiki:${rawId}`;
}

export function stripWikiPrefix(canonicalId: string): string {
  return canonicalId.replace(/^(wiki:|msg:)/, '');
}

/**
 * Loads workspace-scoped wiki metadata (custom pages, parent hierarchy, promoted messages).
 */
export function loadWikiStore(userId?: string): WikiStoreState {
  if (!userId) {
    return { customPages: [], parentByPageId: {}, promotedMessageIds: [] };
  }
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${userId}`);
    if (!raw) return { customPages: [], parentByPageId: {}, promotedMessageIds: [] };
    const parsed = JSON.parse(raw) as Partial<WikiStoreState>;
    return {
      customPages: Array.isArray(parsed.customPages) ? parsed.customPages : [],
      parentByPageId:
        parsed.parentByPageId && typeof parsed.parentByPageId === 'object'
          ? parsed.parentByPageId
          : {},
      promotedMessageIds: Array.isArray(parsed.promotedMessageIds)
        ? parsed.promotedMessageIds
        : [],
    };
  } catch {
    return { customPages: [], parentByPageId: {}, promotedMessageIds: [] };
  }
}

export function saveWikiStore(userId: string | undefined, store: WikiStoreState): void {
  if (!userId) return;
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${userId}`, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Parses [[Title]] and [[id|Label]] wiki-links while ignoring fenced and inline code spans.
 */
export function splitByWikiLinks(text: string): WikiTextSegment[] {
  if (!text || !text.includes('[[')) {
    return text ? [{ type: 'text', value: text }] : [];
  }

  const segments: WikiTextSegment[] = [];
  const tokenRegex = /(```[\s\S]*?```|`[^`\n]+`|\[\[([^\]\n]+)\]\])/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(text)) !== null) {
    const full = match[0];
    const inner = match[2];
    if (inner === undefined) {
      // Code fence or inline code span — keep untouched
      continue;
    }

    if (match.index > lastIndex) {
      segments.push({ type: 'text', value: text.slice(lastIndex, match.index) });
    }

    const trimmedInner = inner.trim();
    if (!trimmedInner) {
      segments.push({ type: 'text', value: full });
    } else {
      const pipeIdx = trimmedInner.indexOf('|');
      let targetTitle: string;
      let targetId: string | undefined;
      let displayLabel: string;

      if (pipeIdx !== -1) {
        const left = trimmedInner.slice(0, pipeIdx).trim();
        const right = trimmedInner.slice(pipeIdx + 1).trim();
        if (left.startsWith('msg:') || left.startsWith('wiki:')) {
          targetId = left;
          targetTitle = right || left;
          displayLabel = right || left;
        } else {
          targetTitle = left;
          displayLabel = right || left;
        }
      } else if (trimmedInner.startsWith('msg:') || trimmedInner.startsWith('wiki:')) {
        targetId = trimmedInner;
        targetTitle = trimmedInner;
        displayLabel = trimmedInner;
      } else {
        targetTitle = trimmedInner;
        displayLabel = trimmedInner;
      }

      segments.push({
        type: 'link',
        token: {
          raw: full,
          targetTitle,
          targetId,
          displayLabel,
          start: match.index,
          end: match.index + full.length,
        },
      });
    }

    lastIndex = match.index + full.length;
  }

  if (lastIndex < text.length) {
    segments.push({ type: 'text', value: text.slice(lastIndex) });
  }

  return segments;
}

export function parseWikiLinks(text: string): WikiLinkToken[] {
  const out: WikiLinkToken[] = [];
  for (const seg of splitByWikiLinks(text)) {
    if (seg.type === 'link') out.push(seg.token);
  }
  return out;
}

/**
 * Extracts a Markdown heading title if the first non-empty line starts with #, ##, or ###.
 */
export function extractPageTitle(text: string): string | null {
  if (!text) return null;
  const lines = text.split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const match = /^#{1,3}\s+(.+)$/.exec(trimmed);
    if (match) {
      const cleaned = match[1].replace(/\*\*/g, '').replace(/`/g, '').trim();
      return cleaned ? cleaned.slice(0, 120) : null;
    }
    return null;
  }
  return null;
}

export function buildPageExcerpt(text: string, maxLen = 140): string {
  if (!text) return '';
  const withoutCode = text.replace(/```[\s\S]*?```/g, ' ');
  const lines = withoutCode
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return '';
  const startIdx = /^#{1,3}\s+/.test(lines[0]) && lines.length > 1 ? 1 : 0;
  const joined = lines
    .slice(startIdx)
    .join(' ')
    .replace(/^[-*!>]\s+/, '')
    .replace(/\[[ xX]\]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (joined.length <= maxLen) return joined;
  return `${joined.slice(0, maxLen).trimEnd()}…`;
}

export function getLinkSnippet(text: string, token: WikiLinkToken, radius = 48): string {
  const clean = text.replace(/\n+/g, ' ');
  const start = Math.max(0, token.start - radius);
  const end = Math.min(clean.length, token.end + radius);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < clean.length ? '…' : '';
  return `${prefix}${clean.slice(start, end).trim()}${suffix}`;
}

/**
 * Checks whether moving `pageId` under `candidateParentId` would introduce a cycle.
 */
export function wouldCreateCycle(
  pageId: string,
  candidateParentId: string | null,
  pagesById: Map<string, WikiPageRecord>
): boolean {
  if (!candidateParentId) return false;
  if (candidateParentId === pageId) return true;
  const visited = new Set<string>([pageId]);
  let cursor: string | null = candidateParentId;
  while (cursor) {
    if (visited.has(cursor)) return true;
    visited.add(cursor);
    cursor = pagesById.get(cursor)?.parentId || null;
  }
  return false;
}

/**
 * Builds Root -> Parent -> Current breadcrumbs safely without risk of infinite loops.
 */
export function getWikiBreadcrumbs(
  pageId: string,
  pagesById: Map<string, WikiPageRecord>
): WikiPageRecord[] {
  const trail: WikiPageRecord[] = [];
  const visited = new Set<string>();
  let cursor: WikiPageRecord | undefined = pagesById.get(pageId);
  while (cursor && !visited.has(cursor.id)) {
    visited.add(cursor.id);
    trail.unshift(cursor);
    cursor = cursor.parentId ? pagesById.get(cursor.parentId) : undefined;
  }
  return trail;
}

function buildWikiTree(pages: WikiPageRecord[]): WikiTreeNode[] {
  const byId = new Map<string, WikiPageRecord>();
  for (const p of pages) byId.set(p.id, p);

  const buildNode = (page: WikiPageRecord, depth: number, path: Set<string>): WikiTreeNode => {
    const nextPath = new Set(path);
    nextPath.add(page.id);
    const children: WikiTreeNode[] = [];
    for (const childId of page.childrenIds) {
      if (nextPath.has(childId)) continue;
      const child = byId.get(childId);
      if (!child) continue;
      children.push(buildNode(child, depth + 1, nextPath));
    }
    children.sort((a, b) => a.page.title.localeCompare(b.page.title));
    return { page, depth, children };
  };

  const roots = pages.filter((p) => !p.parentId || !byId.has(p.parentId) || p.parentId === p.id);
  roots.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return roots.map((r) => buildNode(r, 0, new Set()));
}

/**
 * Builds the complete live wiki index: pages, normalized lookups, backlinks, and collapsible tree.
 */
export function buildWikiIndex(
  messages: ChatMessage[],
  conversations: ChatConversation[],
  store: WikiStoreState
): WikiIndex {
  const convTitleById = new Map<string, string>();
  for (const c of conversations) {
    convTitleById.set(c.id, c.title || 'Chat');
  }

  const promotedSet = new Set(store.promotedMessageIds);
  const pagesById = new Map<string, WikiPageRecord>();
  const pagesByTitle = new Map<string, WikiPageRecord>();
  const pages: WikiPageRecord[] = [];

  const registerPage = (record: WikiPageRecord) => {
    pagesById.set(record.id, record);
    pages.push(record);
    const key = normalizeWikiTitle(record.title);
    if (key && !pagesByTitle.has(key)) {
      pagesByTitle.set(key, record);
    }
  };

  // 1. Custom wiki pages created via Wiki Tree or clicking unresolved [[links]]
  for (const cp of store.customPages) {
    const id = wikiPageId(cp.id);
    const overrideParent = Object.prototype.hasOwnProperty.call(store.parentByPageId, id)
      ? store.parentByPageId[id]
      : cp.parentId;
    registerPage({
      id,
      source: 'wiki',
      title: cp.title.trim() || 'Untitled page',
      content: cp.content,
      excerpt: buildPageExcerpt(cp.content),
      parentId: overrideParent || null,
      conversationId: cp.conversationId,
      conversationTitle: cp.conversationId ? convTitleById.get(cp.conversationId) : undefined,
      authorId: cp.authorId,
      authorName: cp.authorName,
      createdAt: cp.createdAt,
      updatedAt: cp.updatedAt,
      outgoingLinks: parseWikiLinks(cp.content),
      backlinks: [],
      childrenIds: [],
    });
  }

  // 2. Message-backed pages (notionBlock content pages, databases, # headings, or promoted notes)
  for (const msg of messages) {
    if (msg.deleted) continue;
    if (msg.attachment?.call?.isCall || msg.attachment?.snap?.isSnap) continue;
    const isDb = Boolean(msg.attachment?.database?.isDatabase);
    const isContent = Boolean(msg.attachment?.notionBlock?.isContent);
    const headingTitle = msg.text ? extractPageTitle(msg.text) : null;
    const isPromoted = promotedSet.has(msg.id);
    if (!isContent && !headingTitle && !isDb && !isPromoted) continue;

    const title = isDb
      ? msg.attachment!.database!.title || 'Untitled table'
      : isContent
      ? extractDocTitle(msg)
      : headingTitle || buildPageExcerpt(msg.text, 56) || 'Untitled page';
    const id = msgPageId(msg.id);
    const parentId = Object.prototype.hasOwnProperty.call(store.parentByPageId, id)
      ? store.parentByPageId[id]
      : null;

    registerPage({
      id,
      source: 'message',
      title,
      content: msg.text || '',
      excerpt: isDb
        ? msg.attachment?.database?.description || `${msg.attachment?.database?.rows.length || 0} rows`
        : buildPageExcerpt(msg.text),
      parentId: parentId || null,
      conversationId: msg.conversationId,
      conversationTitle: convTitleById.get(msg.conversationId),
      messageId: msg.id,
      authorId: msg.senderId,
      authorName: msg.senderName,
      createdAt: msg.createdAt,
      updatedAt:
        msg.attachment?.database?.updatedAt ||
        msg.attachment?.notionBlock?.updatedAt ||
        msg.createdAt,
      outgoingLinks: parseWikiLinks(msg.text || ''),
      backlinks: [],
      childrenIds: [],
      rawMessage: msg,
    });
  }

  // 3. Link children to parents cleanly (ignoring cycles & dangling ids)
  for (const page of pages) {
    if (page.parentId && pagesById.has(page.parentId) && page.parentId !== page.id) {
      if (!wouldCreateCycle(page.id, page.parentId, pagesById)) {
        pagesById.get(page.parentId)!.childrenIds.push(page.id);
      } else {
        page.parentId = null;
      }
    } else if (page.parentId && !pagesById.has(page.parentId)) {
      page.parentId = null;
    }
  }

  // 4. Compute Backlinks from ALL custom wiki pages AND ALL non-deleted messages
  const addBacklink = (target: WikiPageRecord, ref: WikiBacklinkRef) => {
    if (ref.sourceId === target.id) return;
    if (target.backlinks.some((b) => b.sourceId === ref.sourceId)) return;
    target.backlinks.push(ref);
  };

  for (const cp of store.customPages) {
    const sourceId = wikiPageId(cp.id);
    const links = parseWikiLinks(cp.content);
    for (const token of links) {
      const target =
        (token.targetId && pagesById.get(token.targetId)) ||
        pagesByTitle.get(normalizeWikiTitle(token.targetTitle));
      if (!target) continue;
      addBacklink(target, {
        sourceId,
        sourceTitle: cp.title,
        sourceType: 'wiki',
        conversationId: cp.conversationId,
        conversationTitle: cp.conversationId ? convTitleById.get(cp.conversationId) : 'Wiki',
        authorName: cp.authorName,
        snippet: getLinkSnippet(cp.content, token),
        createdAt: cp.updatedAt,
      });
    }
  }

  for (const msg of messages) {
    if (msg.deleted || !msg.text || !msg.text.includes('[[')) continue;
    const links = parseWikiLinks(msg.text);
    if (links.length === 0) continue;
    const sourceId = msgPageId(msg.id);
    const existingPage = pagesById.get(sourceId);
    const sourceTitle =
      existingPage?.title ||
      extractPageTitle(msg.text) ||
      buildPageExcerpt(msg.text, 52) ||
      `Message by ${msg.senderName}`;

    for (const token of links) {
      const target =
        (token.targetId && pagesById.get(token.targetId)) ||
        pagesByTitle.get(normalizeWikiTitle(token.targetTitle));
      if (!target) continue;
      addBacklink(target, {
        sourceId,
        sourceTitle,
        sourceType: 'message',
        conversationId: msg.conversationId,
        conversationTitle: convTitleById.get(msg.conversationId) || 'Chat',
        messageId: msg.id,
        authorName: msg.senderName,
        snippet: getLinkSnippet(msg.text, token),
        createdAt: msg.createdAt,
      });
    }
  }

  // Sort backlinks newest-first and track counts for messages
  const backlinkCountsByMessageId = new Map<string, number>();
  for (const page of pages) {
    page.backlinks.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    if (page.messageId && page.backlinks.length > 0) {
      backlinkCountsByMessageId.set(page.messageId, page.backlinks.length);
    }
  }

  const resolvedTitles = new Set<string>(pagesByTitle.keys());
  const resolvedIds = new Set<string>(pagesById.keys());
  const autocompleteOptions = [...pages]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((p) => ({
      id: p.id,
      title: p.title,
      subtitle: p.source === 'wiki' ? 'Wiki page' : p.conversationTitle || 'Chat note',
    }));

  return {
    pages,
    pagesById,
    pagesByTitle,
    resolvedTitles,
    resolvedIds,
    backlinkCountsByMessageId,
    tree: buildWikiTree(pages),
    autocompleteOptions,
  };
}

/**
 * Resolves a [[...]] wiki-link target against the current index.
 */
export function resolveWikiLink(
  index: WikiIndex,
  link: { title: string; id?: string }
): WikiPageRecord | null {
  if (link.id) {
    const byId = index.pagesById.get(link.id);
    if (byId) return byId;
  }
  return index.pagesByTitle.get(normalizeWikiTitle(link.title)) || null;
}

/**
 * Detects an active unclosed `[[query` right before the cursor position for composer autocomplete.
 */
export function detectWikiLinkQuery(
  text: string,
  cursorPos: number
): { query: string; start: number; end: number } | null {
  const safeCursor = Math.max(0, Math.min(cursorPos, text.length));
  const before = text.slice(0, safeCursor);
  const openIdx = before.lastIndexOf('[[');
  if (openIdx === -1) return null;
  const between = before.slice(openIdx + 2);
  if (between.includes(']]') || between.includes('\n')) return null;
  return {
    query: between,
    start: openIdx,
    end: safeCursor,
  };
}

/**
 * Formats a canonical wiki-link snippet for copying/inserting.
 */
export function formatWikiLink(title: string): string {
  return `[[${title.trim()}]]`;
}
