import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  CalendarClock,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
  Table2,
} from 'lucide-react';
import { getConversationDisplay } from '../lib/appwriteConfig';
import {
  addDaysToIsoKey,
  buildCalendarAgendaItems,
  formatFullDateLabel,
  formatShortDateLabel,
  getMonthGridCells,
  toIsoDateKey,
  type CalendarAgendaItem,
} from '../lib/productivity';
import type {
  CalendarEvent,
  CalendarEventCategory,
  ChatConversation,
  ChatMessage,
  ChatUser,
  ScheduledMessage,
} from '../types/chat';

type CalendarFilter = 'all' | 'events' | 'tasks' | 'scheduled';

interface ThreadsCalendarProps {
  currentUserId: string;
  conversations: ChatConversation[];
  messages: ChatMessage[];
  scheduledMessages: ScheduledMessage[];
  calendarEvents: CalendarEvent[];
  profilesMap: Map<string, ChatUser>;
  onOpenNewEvent: (dateKey: string) => void;
  onEditEvent: (event: CalendarEvent) => void;
  onToggleTaskDone: (messageId: string, rowId: string, done: boolean) => void;
  onOpenPageMessage: (messageId: string) => void;
  onOpenChat: (conversationId: string) => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const CATEGORY_LABELS: Record<CalendarEventCategory, string> = {
  meeting: 'Meeting',
  deadline: 'Deadline',
  reminder: 'Reminder',
  personal: 'Personal',
};

const CATEGORY_DOT: Record<CalendarEventCategory, string> = {
  meeting: 'bg-[var(--accent-primary)]',
  deadline: 'bg-rose-500',
  reminder: 'bg-amber-500',
  personal: 'bg-emerald-500',
};

const CATEGORY_CHIP: Record<CalendarEventCategory, string> = {
  meeting: 'bg-[var(--accent-soft)] text-[var(--accent-primary)]',
  deadline: 'bg-rose-500/15 text-rose-600 dark:text-rose-300',
  reminder: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  personal: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
};

const FILTERS: { id: CalendarFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'events', label: 'Events' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'scheduled', label: 'Scheduled' },
];

export function ThreadsCalendar({
  currentUserId,
  conversations,
  messages,
  scheduledMessages,
  calendarEvents,
  profilesMap,
  onOpenNewEvent,
  onEditEvent,
  onToggleTaskDone,
  onOpenPageMessage,
  onOpenChat,
}: ThreadsCalendarProps) {
  const today = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => toIsoDateKey(today), [today]);

  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selectedDateKey, setSelectedDateKey] = useState(todayKey);
  const [filter, setFilter] = useState<CalendarFilter>('all');

  const convMap = useMemo(
    () => new Map(conversations.map((c) => [c.id, c])),
    [conversations]
  );

  const allowedConversationIds = useMemo(
    () =>
      new Set(
        conversations
          .filter((c) => c.participantIds.includes(currentUserId))
          .map((c) => c.id)
      ),
    [conversations, currentUserId]
  );

  const allAgendaItems = useMemo(
    () =>
      buildCalendarAgendaItems({
        events: calendarEvents,
        messages,
        scheduledMessages,
        allowedConversationIds,
      }),
    [calendarEvents, messages, scheduledMessages, allowedConversationIds]
  );

  const filteredItems = useMemo(() => {
    if (filter === 'all') return allAgendaItems;
    if (filter === 'events') return allAgendaItems.filter((i) => i.kind === 'event');
    if (filter === 'tasks') return allAgendaItems.filter((i) => i.kind === 'task');
    return allAgendaItems.filter((i) => i.kind === 'scheduled');
  }, [allAgendaItems, filter]);

  const itemsByDate = useMemo(() => {
    const map = new Map<string, CalendarAgendaItem[]>();
    for (const item of filteredItems) {
      const list = map.get(item.date) || [];
      list.push(item);
      map.set(item.date, list);
    }
    return map;
  }, [filteredItems]);

  const cells = useMemo(() => getMonthGridCells(viewYear, viewMonth), [viewYear, viewMonth]);

  const monthLabel = useMemo(
    () =>
      new Date(viewYear, viewMonth, 1).toLocaleDateString([], {
        month: 'long',
        year: 'numeric',
      }),
    [viewYear, viewMonth]
  );

  const selectedDayItems = itemsByDate.get(selectedDateKey) || [];

  const upcomingItems = useMemo(() => {
    const endKey = addDaysToIsoKey(7);
    return filteredItems
      .filter((item) => item.date >= todayKey && item.date <= endKey)
      .slice(0, 10);
  }, [filteredItems, todayKey]);

  const overdueTaskCount = useMemo(
    () => allAgendaItems.filter((i) => i.kind === 'task' && i.overdue && !i.done).length,
    [allAgendaItems]
  );

  const counts = useMemo(() => {
    let events = 0;
    let tasks = 0;
    let scheduled = 0;
    for (const i of allAgendaItems) {
      if (i.kind === 'event') events += 1;
      else if (i.kind === 'task') tasks += 1;
      else scheduled += 1;
    }
    return { all: allAgendaItems.length, events, tasks, scheduled };
  }, [allAgendaItems]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    const now = new Date();
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    setSelectedDateKey(toIsoDateKey(now));
  };

  const getConvTitle = (conversationId?: string): string | null => {
    if (!conversationId) return null;
    const conv = convMap.get(conversationId);
    if (!conv) return null;
    return getConversationDisplay(conv, currentUserId, profilesMap).title;
  };

  const renderAgendaRow = (item: CalendarAgendaItem, showDate = false) => {
    if (item.kind === 'event') {
      const chatTitle = getConvTitle(item.event.conversationId);
      return (
        <div
          key={item.id}
          className="px-4 py-3 hover:bg-[var(--bg-elevated)]/60 transition-colors flex items-start gap-3"
        >
          <span
            className={`mt-1.5 h-2.5 w-2.5 rounded-full shrink-0 ${CATEGORY_DOT[item.category]}`}
            aria-hidden="true"
          />
          <button
            type="button"
            onClick={() => onEditEvent(item.event)}
            className="flex-1 min-w-0 text-left space-y-0.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13.5px] font-medium text-[var(--text-primary)] truncate">
                {item.title}
              </span>
              {item.time && (
                <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] shrink-0">
                  {item.time}
                  {item.event.endTime ? `–${item.event.endTime}` : ''}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11.5px] text-[var(--text-muted)]">
              <span>{CATEGORY_LABELS[item.category]}</span>
              {showDate && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{formatShortDateLabel(item.date)}</span>
                </>
              )}
              {!item.time && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>All day</span>
                </>
              )}
              {chatTitle && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{chatTitle}</span>
                </>
              )}
            </div>
            {item.event.description && (
              <p className="text-xs text-[var(--text-secondary)] line-clamp-2 pt-0.5">
                {item.event.description}
              </p>
            )}
          </button>
          {item.event.conversationId && (
            <button
              type="button"
              onClick={() => onOpenChat(item.event.conversationId!)}
              className="h-7 w-7 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--accent-primary)] hover:bg-[var(--accent-soft)] shrink-0 transition-colors"
              title="Open linked chat"
              aria-label="Open linked chat"
            >
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      );
    }

    if (item.kind === 'task') {
      const chatTitle = getConvTitle(item.conversationId);
      return (
        <div
          key={item.id}
          className="px-4 py-3 hover:bg-[var(--bg-elevated)]/60 transition-colors flex items-start gap-3"
        >
          <button
            type="button"
            onClick={() => onToggleTaskDone(item.messageId, item.row.id, !item.done)}
            className={`mt-0.5 h-4 w-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
              item.done
                ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] text-[var(--accent-primary-ink)]'
                : 'border-[var(--border-subtle)] hover:border-[var(--accent-primary)] bg-[var(--bg-canvas)]'
            }`}
            aria-label={item.done ? 'Mark task incomplete' : 'Mark task complete'}
          >
            {item.done && <Check className="h-3 w-3 stroke-[2.5]" />}
          </button>
          <button
            type="button"
            onClick={() => onOpenPageMessage(item.messageId)}
            className="flex-1 min-w-0 text-left space-y-0.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`text-[13.5px] font-medium truncate ${
                  item.done ? 'line-through text-[var(--text-muted)]' : 'text-[var(--text-primary)]'
                }`}
              >
                {item.title}
              </span>
              {item.overdue && (
                <span className="text-[11px] font-medium text-rose-500 shrink-0">Overdue</span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11.5px] text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1">
                <Table2 className="h-3 w-3" />
                {item.databaseTitle}
              </span>
              <span aria-hidden="true">·</span>
              <span>{item.statusLabel}</span>
              {item.priority && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize">{item.priority}</span>
                </>
              )}
              {showDate && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{formatShortDateLabel(item.date)}</span>
                </>
              )}
              {chatTitle && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{chatTitle}</span>
                </>
              )}
            </div>
          </button>
        </div>
      );
    }

    const chatTitle = getConvTitle(item.conversationId);
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onOpenChat(item.conversationId)}
        className="w-full px-4 py-3 hover:bg-[var(--bg-elevated)]/60 transition-colors flex items-start gap-3 text-left"
      >
        <CalendarClock className="mt-0.5 h-4 w-4 text-[var(--accent-primary)] shrink-0" />
        <div className="flex-1 min-w-0 space-y-0.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13.5px] font-medium text-[var(--text-primary)] truncate">
              {item.title}
            </span>
            {item.time && (
              <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] shrink-0">
                {item.time}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-1.5 text-[11.5px] text-[var(--text-muted)]">
            <span>Scheduled message</span>
            {showDate && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{formatShortDateLabel(item.date)}</span>
              </>
            )}
            {chatTitle && (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate">{chatTitle}</span>
              </>
            )}
          </div>
        </div>
      </button>
    );
  };

  return (
    <div className="space-y-5 panel-enter">
      {/* Toolbar: Month Controls + Filter Strip + New Event */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <div className="inline-flex items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden shrink-0">
            <button
              type="button"
              onClick={goPrevMonth}
              className="h-9 w-9 flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] transition-colors"
              aria-label="Previous month"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={goToday}
              className="h-9 px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] border-x border-[var(--border-subtle)] transition-colors whitespace-nowrap"
            >
              Today
            </button>
            <button
              type="button"
              onClick={goNextMonth}
              className="h-9 w-9 flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] transition-colors"
              aria-label="Next month"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <h2 className="font-display text-base sm:text-lg font-semibold text-[var(--text-primary)] truncate">
            {monthLabel}
          </h2>
          {overdueTaskCount > 0 && (
            <span className="text-xs text-rose-500 font-medium tabular-nums shrink-0 hidden sm:inline">
              · {overdueTaskCount} overdue
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 justify-between sm:justify-end">
          <div className="inline-flex items-center p-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-x-auto no-scrollbar">
            {FILTERS.map((f) => {
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={`h-7 px-2.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {f.label}
                  {counts[f.id] > 0 && (
                    <span className="ml-1 font-mono text-[10.5px] tabular-nums text-[var(--text-muted)]">
                      {counts[f.id]}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => onOpenNewEvent(selectedDateKey)}
            className="h-9 px-3.5 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New event</span>
          </button>
        </div>
      </div>

      {/* Main Responsive Layout: Month Grid + Selected Day Agenda */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-5 items-start">
        {/* Month Grid */}
        <section
          aria-label={`${monthLabel} calendar`}
          className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden"
        >
          <div className="grid grid-cols-7 border-b border-[var(--border-subtle)]">
            {WEEKDAYS.map((day) => (
              <div
                key={day}
                className="py-2.5 text-center text-[11px] font-medium text-[var(--text-muted)]"
              >
                {day}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 divide-x divide-y divide-[var(--border-subtle)]">
            {cells.map((cell) => {
              const dayItems = itemsByDate.get(cell.dateKey) || [];
              const isSelected = cell.dateKey === selectedDateKey;
              const hasOverdue = dayItems.some((i) => i.kind === 'task' && i.overdue && !i.done);

              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  onClick={() => setSelectedDateKey(cell.dateKey)}
                  className={`min-h-[60px] sm:min-h-[92px] p-1.5 sm:p-2 text-left flex flex-col justify-start gap-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent-primary)] ${
                    isSelected
                      ? 'bg-[var(--accent-soft)]/55'
                      : cell.inCurrentMonth
                      ? 'bg-[var(--bg-canvas)] hover:bg-[var(--bg-elevated)]/60'
                      : 'bg-[var(--bg-surface)]/50 hover:bg-[var(--bg-elevated)]/50 opacity-60'
                  }`}
                >
                  <div className="flex items-center justify-between w-full">
                    <span
                      className={`h-6 min-w-[24px] px-1 rounded-full font-mono text-[11.5px] tabular-nums flex items-center justify-center ${
                        cell.isToday
                          ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] font-semibold'
                          : isSelected
                          ? 'font-semibold text-[var(--accent-primary)]'
                          : hasOverdue
                          ? 'font-semibold text-rose-500'
                          : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {cell.day}
                    </span>
                    {dayItems.length > 0 && (
                      <span className="sm:hidden font-mono text-[10px] tabular-nums text-[var(--text-muted)]">
                        {dayItems.length}
                      </span>
                    )}
                  </div>

                  {/* Mobile dot indicators */}
                  {dayItems.length > 0 && (
                    <div className="flex sm:hidden flex-wrap gap-1 pt-0.5">
                      {dayItems.slice(0, 4).map((item) => (
                        <span
                          key={item.id}
                          className={`h-1.5 w-1.5 rounded-full ${
                            item.kind === 'event'
                              ? CATEGORY_DOT[item.category]
                              : item.kind === 'task'
                              ? item.done
                                ? 'bg-emerald-500'
                                : item.overdue
                                ? 'bg-rose-500'
                                : 'bg-sky-500'
                              : 'bg-[var(--text-muted)]'
                          }`}
                        />
                      ))}
                    </div>
                  )}

                  {/* Desktop compact previews */}
                  <div className="hidden sm:flex flex-col gap-1 w-full min-w-0">
                    {dayItems.slice(0, 2).map((item) => (
                      <div
                        key={item.id}
                        className={`px-1.5 py-0.5 rounded text-[10.5px] font-medium truncate leading-tight ${
                          item.kind === 'event'
                            ? CATEGORY_CHIP[item.category]
                            : item.kind === 'task'
                            ? item.done
                              ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 line-through opacity-75'
                              : item.overdue
                              ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                              : 'bg-sky-500/12 text-sky-700 dark:text-sky-300'
                            : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {item.time ? `${item.time} ` : ''}
                        {item.title}
                      </div>
                    ))}
                    {dayItems.length > 2 && (
                      <span className="px-1 text-[10px] font-mono tabular-nums text-[var(--text-muted)]">
                        +{dayItems.length - 2} more
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Agenda & Upcoming Column */}
        <aside className="space-y-4">
          <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-display text-sm font-semibold text-[var(--text-primary)] truncate">
                  {formatShortDateLabel(selectedDateKey)}
                </h3>
                <p className="text-[11px] text-[var(--text-muted)] truncate">
                  {formatFullDateLabel(selectedDateKey)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenNewEvent(selectedDateKey)}
                className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--accent-primary)] hover:bg-[var(--accent-soft)] transition-colors shrink-0"
                title="Add event on this day"
                aria-label="Add event on this day"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>

            {selectedDayItems.length === 0 ? (
              <div className="px-4 py-8 text-center space-y-3">
                <CalendarDays className="h-6 w-6 text-[var(--text-muted)] mx-auto opacity-70" />
                <div className="space-y-1">
                  <p className="text-xs font-medium text-[var(--text-primary)]">
                    Nothing scheduled
                  </p>
                  <p className="text-[11.5px] text-[var(--text-muted)]">
                    Events, task due dates, and scheduled messages for this day will appear here.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenNewEvent(selectedDateKey)}
                  className="h-8 px-3 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-primary)] text-xs font-medium inline-flex items-center gap-1 hover:opacity-90 transition-opacity"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add event</span>
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)]">
                {selectedDayItems.map((item) => renderAgendaRow(item))}
              </div>
            )}
          </section>

          <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                <span>Next 7 days</span>
              </h3>
              <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                {upcomingItems.length}
              </span>
            </div>
            {upcomingItems.length === 0 ? (
              <p className="px-4 py-6 text-xs text-[var(--text-muted)] text-center">
                No upcoming items this week.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)]">
                {upcomingItems.map((item) => renderAgendaRow(item, true))}
              </div>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
