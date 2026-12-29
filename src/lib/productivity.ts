import type {
  CalendarEvent,
  CalendarEventCategory,
  ChatConversation,
  ChatMessage,
  DatabaseMeta,
  DatabasePriority,
  DatabaseRow,
  DatabaseStatusOption,
  DatabaseViewMode,
  ScheduledMessage,
  TransportMode,
} from '../types/chat';

export interface DocTemplate {
  id: string;
  label: string;
  description: string;
  content: string;
}

export interface DatabaseTemplate {
  id: string;
  label: string;
  description: string;
  title: string;
  defaultView: DatabaseViewMode;
  statuses: DatabaseStatusOption[];
  rows: Array<{
    text: string;
    statusId: string;
    priority?: DatabasePriority;
    dateOffsetDays?: number;
    notes?: string;
  }>;
}

export const DOC_TEMPLATES: DocTemplate[] = [
  {
    id: 'meeting-notes',
    label: 'Meeting Notes',
    description: 'Agenda, discussion summary, and action items',
    content: [
      '# Meeting Notes',
      '! Add attendees and recording link here.',
      '## Agenda',
      '- Review last week progress',
      '- Discuss blockers & decisions',
      '## Key Decisions',
      '- Decision 1:',
      '## Action Items',
      '- [ ] Share follow-up summary',
      '- [ ] Assign owners and due dates',
    ].join('\n'),
  },
  {
    id: 'weekly-standup',
    label: 'Weekly Standup',
    description: 'Completed wins, focus this week, and blockers',
    content: [
      '# Weekly Standup',
      '## Done Last Week',
      '- Shipped update',
      '## Focus This Week',
      '- [ ] Priority milestone 1',
      '- [ ] Priority milestone 2',
      '## Blockers',
      '> Waiting on anything?',
      '  Tag the person who can help unblock.',
    ].join('\n'),
  },
  {
    id: 'decision-log',
    label: 'Decision Log',
    description: 'Context, options considered, and final call',
    content: [
      '# Decision Log',
      '! Status: Proposed',
      '## Context',
      'Briefly describe the problem we need to solve.',
      '## Options Considered',
      '1. Option A — trade-offs',
      '2. Option B — trade-offs',
      '## Decision & Next Steps',
      '- [ ] Confirm rollout owner',
      '- [ ] Schedule check-in review',
    ].join('\n'),
  },
  {
    id: 'spec-brief',
    label: 'Project Brief',
    description: 'Goals, scope checklist, and open questions',
    content: [
      '# Project Brief',
      '## Goal',
      'Define the core outcome and success metric.',
      '## Scope',
      '- [ ] Core deliverable',
      '- [ ] Review with stakeholders',
      '## Open Questions',
      '> Unresolved items',
      '  List assumptions to validate before launch.',
    ].join('\n'),
  },
];

export const DB_TEMPLATES: DatabaseTemplate[] = [
  {
    id: 'project-tracker',
    label: 'Project Tracker',
    description: 'Kanban-ready workflow with priorities & dates',
    title: 'Project tracker',
    defaultView: 'board',
    statuses: [
      { id: 'backlog', label: 'Backlog', tone: 'neutral' },
      { id: 'in_progress', label: 'In progress', tone: 'blue' },
      { id: 'blocked', label: 'Blocked', tone: 'amber' },
      { id: 'done', label: 'Done', tone: 'green' },
    ],
    rows: [
      { text: 'Finalize project scope', statusId: 'done', priority: 'high', dateOffsetDays: -1 },
      { text: 'Draft milestone schedule', statusId: 'in_progress', priority: 'high', dateOffsetDays: 2 },
      { text: 'Review design mockups', statusId: 'backlog', priority: 'medium', dateOffsetDays: 5 },
    ],
  },
  {
    id: 'sprint-checklist',
    label: 'Sprint Checklist',
    description: 'Fast table for current week deliverables',
    title: 'Sprint checklist',
    defaultView: 'table',
    statuses: [
      { id: 'todo', label: 'To do', tone: 'neutral' },
      { id: 'in_progress', label: 'In progress', tone: 'blue' },
      { id: 'done', label: 'Done', tone: 'green' },
    ],
    rows: [
      { text: 'Kickoff planning', statusId: 'in_progress', priority: 'medium', dateOffsetDays: 0 },
      { text: 'Ship release candidate', statusId: 'todo', priority: 'high', dateOffsetDays: 4 },
    ],
  },
  {
    id: 'bug-triage',
    label: 'Bug Triage',
    description: 'Track reported issues by severity & status',
    title: 'Bug triage',
    defaultView: 'table',
    statuses: [
      { id: 'open', label: 'Open', tone: 'red' },
      { id: 'investigating', label: 'Investigating', tone: 'amber' },
      { id: 'fixed', label: 'Fixed', tone: 'green' },
    ],
    rows: [
      { text: 'Reproduce mobile layout overlap', statusId: 'open', priority: 'high', dateOffsetDays: 1 },
      { text: 'Verify edge case on slow network', statusId: 'investigating', priority: 'medium', dateOffsetDays: 3 },
    ],
  },
  {
    id: 'content-calendar',
    label: 'Content Calendar',
    description: 'Plan posts, launches, and deadlines by date',
    title: 'Content calendar',
    defaultView: 'calendar',
    statuses: [
      { id: 'idea', label: 'Idea', tone: 'neutral' },
      { id: 'drafting', label: 'Drafting', tone: 'blue' },
      { id: 'ready', label: 'Ready', tone: 'amber' },
      { id: 'published', label: 'Published', tone: 'green' },
    ],
    rows: [
      { text: 'Launch announcement post', statusId: 'drafting', priority: 'high', dateOffsetDays: 2 },
      { text: 'Customer spotlight recap', statusId: 'idea', priority: 'low', dateOffsetDays: 7 },
    ],
  },
];

export const DEFAULT_DATABASE_STATUSES: DatabaseStatusOption[] = [
  { id: 'todo', label: 'To do', tone: 'neutral' },
  { id: 'in_progress', label: 'In progress', tone: 'blue' },
  { id: 'done', label: 'Done', tone: 'green' },
];

export function toIsoDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDaysToIsoKey(offsetDays: number, baseDate: Date = new Date()): string {
  const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
  d.setDate(d.getDate() + offsetDays);
  return toIsoDateKey(d);
}

export function parseIsoDateKey(key: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const d = new Date(year, month, day);
  if (Number.isNaN(d.getTime())) return null;
  return d;
}

export function formatShortDateLabel(isoKey: string): string {
  const todayKey = toIsoDateKey(new Date());
  if (isoKey === todayKey) return 'Today';
  const tomorrowKey = addDaysToIsoKey(1);
  if (isoKey === tomorrowKey) return 'Tomorrow';
  const yesterdayKey = addDaysToIsoKey(-1);
  if (isoKey === yesterdayKey) return 'Yesterday';
  const parsed = parseIsoDateKey(isoKey);
  if (!parsed) return isoKey;
  return parsed.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function formatFullDateLabel(isoKey: string): string {
  const parsed = parseIsoDateKey(isoKey);
  if (!parsed) return isoKey;
  return parsed.toLocaleDateString([], {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export function isOverdueDate(isoKey?: string, done?: boolean): boolean {
  if (!isoKey || done) return false;
  return isoKey < toIsoDateKey(new Date());
}

export function isDueSoonDate(isoKey?: string, done?: boolean, daysAhead = 7): boolean {
  if (!isoKey || done) return false;
  const today = toIsoDateKey(new Date());
  const limit = addDaysToIsoKey(daysAhead);
  return isoKey >= today && isoKey <= limit;
}

export interface MonthGridCell {
  dateKey: string;
  day: number;
  inCurrentMonth: boolean;
  isToday: boolean;
}

export function getMonthGridCells(year: number, monthIndex: number): MonthGridCell[] {
  const firstDay = new Date(year, monthIndex, 1);
  const startWeekday = firstDay.getDay(); // 0 = Sun
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const prevMonthDays = new Date(year, monthIndex, 0).getDate();
  const todayKey = toIsoDateKey(new Date());

  const cells: MonthGridCell[] = [];

  for (let i = startWeekday - 1; i >= 0; i -= 1) {
    const day = prevMonthDays - i;
    const d = new Date(year, monthIndex - 1, day);
    const dateKey = toIsoDateKey(d);
    cells.push({ dateKey, day, inCurrentMonth: false, isToday: dateKey === todayKey });
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const d = new Date(year, monthIndex, day);
    const dateKey = toIsoDateKey(d);
    cells.push({ dateKey, day, inCurrentMonth: true, isToday: dateKey === todayKey });
  }

  const remaining = cells.length % 7 === 0 ? 0 : 7 - (cells.length % 7);
  for (let day = 1; day <= remaining; day += 1) {
    const d = new Date(year, monthIndex + 1, day);
    const dateKey = toIsoDateKey(d);
    cells.push({ dateKey, day, inCurrentMonth: false, isToday: dateKey === todayKey });
  }

  return cells;
}

export function extractDocTitle(message: ChatMessage): string {
  if (message.attachment?.database?.isDatabase) {
    return message.attachment.database.title || 'Untitled table';
  }
  if (message.attachment?.notionBlock?.title) {
    return message.attachment.notionBlock.title;
  }
  const lines = (message.text || '').split('\n');
  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('# ')) return trimmed.slice(2).trim().slice(0, 72);
    if (trimmed.startsWith('## ')) return trimmed.slice(3).trim().slice(0, 72);
    return trimmed.replace(/^[-*]\s*\[[ xX]\]\s*/, '').slice(0, 64);
  }
  return 'Untitled note';
}

export interface ParsedChecklistTask {
  key: string;
  messageId: string;
  conversationId: string;
  lineIndex: number;
  text: string;
  done: boolean;
  sourceTitle: string;
  createdAt: string;
}

export function parseChecklistTasksFromMessage(message: ChatMessage): ParsedChecklistTask[] {
  if (message.deleted || !message.text) return [];
  const lines = message.text.split('\n');
  const sourceTitle = extractDocTitle(message);
  const out: ParsedChecklistTask[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const match = lines[i].match(/^\s*[-*]\s*\[([ xX])\]\s*(.+)$/);
    if (!match) continue;
    out.push({
      key: `chk-${message.id}-${i}`,
      messageId: message.id,
      conversationId: message.conversationId,
      lineIndex: i,
      text: match[2].trim(),
      done: match[1].toLowerCase() === 'x',
      sourceTitle,
      createdAt: message.createdAt,
    });
  }
  return out;
}

export function isContentDocumentMessage(message: ChatMessage): boolean {
  if (message.deleted || message.attachment?.snap?.isSnap) return false;
  if (message.attachment?.database?.isDatabase) return false;
  if (message.attachment?.poll?.isPoll) return false;
  if (message.attachment?.rss?.isRss) return false;
  if (message.attachment?.call?.isCall) return false;
  if (message.attachment?.notionBlock?.isContent) return true;
  if (!message.text) return false;
  return /^(#{1,2}\s+|[-*]\s*\[[ xX]\]\s*|> |! |```)/m.test(message.text);
}

export type CalendarAgendaItem =
  | {
      kind: 'event';
      id: string;
      date: string;
      time?: string;
      title: string;
      category: CalendarEventCategory;
      event: CalendarEvent;
    }
  | {
      kind: 'task';
      id: string;
      date: string;
      time?: string;
      title: string;
      done: boolean;
      overdue: boolean;
      priority?: DatabasePriority;
      databaseTitle: string;
      messageId: string;
      conversationId: string;
      row: DatabaseRow;
      statusLabel: string;
    }
  | {
      kind: 'scheduled';
      id: string;
      date: string;
      time?: string;
      title: string;
      conversationId: string;
      scheduled: ScheduledMessage;
    };

export function buildCalendarAgendaItems(params: {
  events: CalendarEvent[];
  messages: ChatMessage[];
  scheduledMessages: ScheduledMessage[];
  allowedConversationIds: Set<string>;
}): CalendarAgendaItem[] {
  const { events, messages, scheduledMessages, allowedConversationIds } = params;
  const items: CalendarAgendaItem[] = [];

  for (const event of events) {
    if (!event.date) continue;
    items.push({
      kind: 'event',
      id: `ev-${event.id}`,
      date: event.date,
      time: event.allDay ? undefined : event.time,
      title: event.title,
      category: event.category,
      event,
    });
  }

  for (const msg of messages) {
    if (msg.deleted || !msg.attachment?.database?.isDatabase) continue;
    if (!allowedConversationIds.has(msg.conversationId)) continue;
    const db = msg.attachment.database;
    for (const row of db.rows) {
      if (!row.date) continue;
      const status = db.statuses.find((s) => s.id === row.statusId);
      items.push({
        kind: 'task',
        id: `task-${msg.id}-${row.id}`,
        date: row.date,
        title: row.text,
        done: row.done,
        overdue: isOverdueDate(row.date, row.done),
        priority: row.priority,
        databaseTitle: db.title || 'Untitled table',
        messageId: msg.id,
        conversationId: msg.conversationId,
        row,
        statusLabel: status?.label || 'Task',
      });
    }
  }

  for (const sched of scheduledMessages) {
    if (!allowedConversationIds.has(sched.conversationId)) continue;
    const dt = new Date(sched.sendAt);
    if (Number.isNaN(dt.getTime())) continue;
    const dateKey = toIsoDateKey(dt);
    const time = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
    const preview = sched.poll?.isPoll
      ? `Poll: ${sched.poll.question}`
      : sched.text || 'Scheduled message';
    items.push({
      kind: 'scheduled',
      id: `sched-${sched.id}`,
      date: dateKey,
      time,
      title: preview,
      conversationId: sched.conversationId,
      scheduled: sched,
    });
  }

  return items.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    if (a.time && b.time) return a.time.localeCompare(b.time);
    if (a.time && !b.time) return 1;
    if (!a.time && b.time) return -1;
    return a.title.localeCompare(b.title);
  });
}

export function buildDatabaseFromTemplate(template: DatabaseTemplate): DatabaseMeta {
  const now = new Date().toISOString();
  return {
    isDatabase: true,
    title: template.title,
    description: template.description,
    defaultView: template.defaultView,
    templateId: template.id,
    updatedAt: now,
    statuses: template.statuses.map((s) => ({ ...s })),
    rows: template.rows.map((r, idx) => ({
      id: crypto.randomUUID().slice(0, 12),
      text: r.text,
      statusId: r.statusId,
      done: template.statuses.find((s) => s.id === r.statusId)?.tone === 'green',
      priority: r.priority,
      date: typeof r.dateOffsetDays === 'number' ? addDaysToIsoKey(r.dateOffsetDays) : undefined,
      notes: r.notes,
      order: idx,
      updatedAt: now,
    })),
  };
}

export function mergeDatabaseChanges(
  latestDb: DatabaseMeta,
  incomingDb: DatabaseMeta
): DatabaseMeta {
  const latestMap = new Map(latestDb.rows.map((r) => [r.id, r]));
  const mergedRows: DatabaseRow[] = incomingDb.rows.map((row) => {
    const prev = latestMap.get(row.id);
    if (!prev) return row;
    const prevTime = prev.updatedAt || '';
    const nextTime = row.updatedAt || '';
    return nextTime >= prevTime ? row : prev;
  });
  return {
    ...latestDb,
    ...incomingDb,
    rows: mergedRows,
    updatedAt: new Date().toISOString(),
  };
}

export function getCalendarStorageKey(mode: TransportMode, userId: string): string {
  return `relay_calendar_events_v1_${mode}_${userId}`;
}

export function loadCalendarEvents(mode: TransportMode, userId: string): CalendarEvent[] {
  try {
    const raw = localStorage.getItem(getCalendarStorageKey(mode, userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CalendarEvent =>
        Boolean(item && typeof item.id === 'string' && typeof item.title === 'string' && typeof item.date === 'string')
    );
  } catch {
    return [];
  }
}

export function saveCalendarEvents(mode: TransportMode, userId: string, events: CalendarEvent[]): void {
  try {
    localStorage.setItem(getCalendarStorageKey(mode, userId), JSON.stringify(events));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadDatabaseViewPref(dbKey: string, fallback: DatabaseViewMode = 'table'): DatabaseViewMode {
  try {
    const val = localStorage.getItem(`relay_db_view_v1_${dbKey}`);
    if (val === 'table' || val === 'board' || val === 'calendar') return val;
  } catch {
    // Ignore
  }
  return fallback;
}

export function saveDatabaseViewPref(dbKey: string, mode: DatabaseViewMode): void {
  try {
    localStorage.setItem(`relay_db_view_v1_${dbKey}`, mode);
  } catch {
    // Ignore
  }
}

export function loadThreadsSubTab(): 'threads' | 'calendar' {
  try {
    return localStorage.getItem('relay_threads_subtab_v1') === 'calendar' ? 'calendar' : 'threads';
  } catch {
    return 'threads';
  }
}

export function saveThreadsSubTab(tab: 'threads' | 'calendar'): void {
  try {
    localStorage.setItem('relay_threads_subtab_v1', tab);
  } catch {
    // Ignore
  }
}

export function getConversationNameById(
  conversationId: string | undefined,
  conversations: ChatConversation[],
  fallback = 'Chat'
): string {
  if (!conversationId) return fallback;
  const conv = conversations.find((c) => c.id === conversationId);
  return conv?.title || fallback;
}

export function loadChatOrders(mode: TransportMode, userId: string): Record<string, string[]> {
  try {
    const raw = localStorage.getItem(`relay_chat_order_v1_${mode}_${userId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, string[]>;
    }
  } catch {
    // Ignore
  }
  return {};
}

export function saveChatOrders(
  mode: TransportMode,
  userId: string,
  orders: Record<string, string[]>
): void {
  try {
    localStorage.setItem(`relay_chat_order_v1_${mode}_${userId}`, JSON.stringify(orders));
  } catch {
    // Ignore
  }
}

export type ChatSortMode = 'timestamp' | 'arranged';

export function loadChatSortModes(
  mode: TransportMode,
  userId: string
): Record<string, ChatSortMode> {
  try {
    const raw = localStorage.getItem(`relay_chat_sort_v1_${mode}_${userId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, ChatSortMode>;
    }
  } catch {
    // Ignore
  }
  return {};
}

export function saveChatSortModes(
  mode: TransportMode,
  userId: string,
  sortModes: Record<string, ChatSortMode>
): void {
  try {
    localStorage.setItem(`relay_chat_sort_v1_${mode}_${userId}`, JSON.stringify(sortModes));
  } catch {
    // Ignore
  }
}

export function loadThreadOrders(mode: TransportMode, userId: string): Record<string, string[]> {
  try {
    const raw = localStorage.getItem(`relay_thread_order_v1_${mode}_${userId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, string[]>;
    }
  } catch {
    // Ignore
  }
  return {};
}

export function saveThreadOrders(
  mode: TransportMode,
  userId: string,
  orders: Record<string, string[]>
): void {
  try {
    localStorage.setItem(`relay_thread_order_v1_${mode}_${userId}`, JSON.stringify(orders));
  } catch {
    // Ignore
  }
}

export function loadThreadSortModes(
  mode: TransportMode,
  userId: string
): Record<string, ChatSortMode> {
  try {
    const raw = localStorage.getItem(`relay_thread_sort_v1_${mode}_${userId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, ChatSortMode>;
    }
  } catch {
    // Ignore
  }
  return {};
}

export function saveThreadSortModes(
  mode: TransportMode,
  userId: string,
  sortModes: Record<string, ChatSortMode>
): void {
  try {
    localStorage.setItem(`relay_thread_sort_v1_${mode}_${userId}`, JSON.stringify(sortModes));
  } catch {
    // Ignore
  }
}

