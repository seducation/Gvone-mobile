import { useState, type FormEvent } from 'react';
import {
  Bot,
  Check,
  Eye,
  EyeOff,
  Loader2,
  Rss,
  Search,
  ShieldCheck,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import {
  GEMINI_MODEL_OPTIONS,
  OPENAI_MODEL_OPTIONS,
  RSS_PRESETS,
} from '../lib/appwriteConfig';
import { fetchMcpTools } from '../lib/botClient';
import { fetchRssFeed } from '../lib/rssClient';
import type { BotConversationConfig, BotProvider, ChatUser, McpToolSummary } from '../types/chat';
import { Avatar } from './Avatar';

export interface CreateBotInput {
  config: BotConversationConfig;
  apiKey: string;
  rememberOnDevice: boolean;
  participantIds: string[];
  mcpTools?: McpToolSummary[];
  mcpRouterApiKey?: string;
}

interface NewChatModalProps {
  open: boolean;
  currentUserId: string;
  profiles: ChatUser[];
  onClose: () => void;
  onStartDirect: (userId: string) => Promise<void>;
  onCreateGroup: (title: string, description: string, participantIds: string[]) => Promise<void>;
  onCreateRss?: (title: string, feedUrl: string, participantIds: string[], prefetchedItems?: { guid: string; title: string; link: string; summary: string; imageUrl?: string; pubDate?: string }[]) => Promise<void>;
  onCreateBot?: (input: CreateBotInput) => Promise<void>;
}

export function NewChatModal({
  open,
  currentUserId,
  profiles,
  onClose,
  onStartDirect,
  onCreateGroup,
  onCreateRss,
  onCreateBot,
}: NewChatModalProps) {
  const [tab, setTab] = useState<'direct' | 'group' | 'rss' | 'bot'>('direct');
  const [query, setQuery] = useState('');
  const [groupTitle, setGroupTitle] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [rssUrl, setRssUrl] = useState('');
  const [rssTitle, setRssTitle] = useState('');

  // AI Bot state
  const [botProvider, setBotProvider] = useState<BotProvider>('gemini');
  const [botName, setBotName] = useState('');
  const [botApiKey, setBotApiKey] = useState('');
  const [showBotKey, setShowBotKey] = useState(false);
  const [rememberBotKey, setRememberBotKey] = useState(false);
  const [botModel, setBotModel] = useState('gemini-helium');
  const [customModel, setCustomModel] = useState('');
  const [botEndpoint, setBotEndpoint] = useState('');
  const [botSystemPrompt, setBotSystemPrompt] = useState('');
  const [mcpTools, setMcpTools] = useState<McpToolSummary[]>([]);
  const [testingMcp, setTestingMcp] = useState(false);
  const [mcpTestMsg, setMcpTestMsg] = useState<string | null>(null);
  const [showAdvancedBot, setShowAdvancedBot] = useState(false);
  const [mcpRouterProvider, setMcpRouterProvider] = useState<'' | 'gemini' | 'openai'>('');
  const [mcpRouterApiKey, setMcpRouterApiKey] = useState('');

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const others = profiles.filter((p) => p.id !== currentUserId);
  const q = query.trim().toLowerCase();
  const filtered = q
    ? others.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.email.toLowerCase().includes(q) ||
          (p.phone || '').toLowerCase().includes(q)
      )
    : others;

  const toggleMember = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleDirect = async (targetId: string) => {
    setError(null);
    setSubmitting(true);
    try {
      await onStartDirect(targetId);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open chat.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGroupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!groupTitle.trim()) {
      setError('Enter a group name.');
      return;
    }
    setSubmitting(true);
    try {
      await onCreateGroup(groupTitle.trim(), groupDesc.trim(), selectedIds);
      setGroupTitle('');
      setGroupDesc('');
      setSelectedIds([]);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create group.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRssSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!onCreateRss) return;
    setError(null);
    const trimmedUrl = rssUrl.trim();
    if (!/^https?:\/\/.+/i.test(trimmedUrl)) {
      setError('Enter a valid http:// or https:// RSS feed URL.');
      return;
    }
    setSubmitting(true);
    try {
      const feed = await fetchRssFeed(trimmedUrl);
      const finalTitle = rssTitle.trim() || feed.feedTitle || 'RSS Feed';
      await onCreateRss(finalTitle, feed.feedUrl, selectedIds, feed.items);
      setRssUrl('');
      setRssTitle('');
      setSelectedIds([]);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create RSS feed chat.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSelectBotProvider = (next: BotProvider) => {
    setBotProvider(next);
    setError(null);
    setMcpTestMsg(null);
    setCustomModel('');
    if (next === 'gemini') setBotModel('gemini-helium');
    else if (next === 'openai') setBotModel('gpt-4o-mini');
    else setBotModel('');
  };

  const handleTestMcp = async () => {
    const trimmed = botEndpoint.trim();
    if (!/^https?:\/\/.+/i.test(trimmed)) {
      setError('Enter a valid http:// or https:// MCP server URL.');
      return;
    }
    setError(null);
    setMcpTestMsg(null);
    setTestingMcp(true);
    try {
      const res = await fetchMcpTools({
        endpoint: trimmed,
        apiKey: botApiKey.trim() || undefined,
      });
      setMcpTools(res.tools);
      if (!botName.trim() && res.serverName) setBotName(res.serverName);
      setMcpTestMsg(
        `Connected${res.serverName ? ` to ${res.serverName}` : ''} · ${res.tools.length} ${
          res.tools.length === 1 ? 'tool' : 'tools'
        } loaded`
      );
    } catch (err) {
      setMcpTools([]);
      setError(err instanceof Error ? err.message : 'Could not reach MCP server.');
    } finally {
      setTestingMcp(false);
    }
  };

  const handleBotSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!onCreateBot) return;
    setError(null);
    const trimmedKey = botApiKey.trim();
    const trimmedEndpoint = botEndpoint.trim();
    if (botProvider === 'gemini' && !trimmedKey) {
      setError('Enter your Gemini API key.');
      return;
    }
    if (botProvider === 'openai' && !trimmedKey) {
      setError('Enter your OpenAI / ChatGPT API key.');
      return;
    }
    if (botProvider === 'mcp' && !/^https?:\/\/.+/i.test(trimmedEndpoint)) {
      setError('Enter a valid http:// or https:// MCP server URL.');
      return;
    }
    if (botProvider === 'openai' && trimmedEndpoint && !/^https?:\/\/.+/i.test(trimmedEndpoint)) {
      setError('Base URL must start with http:// or https://.');
      return;
    }

    const defaultName =
      botProvider === 'gemini'
        ? 'Gemini Bot'
        : botProvider === 'openai'
          ? 'ChatGPT Bot'
          : 'MCP Bot';
    const resolvedModel =
      botProvider === 'mcp'
        ? undefined
        : customModel.trim() || botModel.trim() || (botProvider === 'gemini' ? 'gemini-helium' : 'gpt-4o-mini');

    setSubmitting(true);
    try {
      await onCreateBot({
        config: {
          provider: botProvider,
          botName: botName.trim() || defaultName,
          model: resolvedModel,
          endpoint: trimmedEndpoint || undefined,
          systemPrompt: botSystemPrompt.trim() || undefined,
          mcpRouterProvider:
            botProvider === 'mcp' && mcpRouterProvider && mcpRouterApiKey.trim()
              ? mcpRouterProvider
              : undefined,
          mcpRouterModel:
            botProvider === 'mcp' && mcpRouterProvider && mcpRouterApiKey.trim()
              ? mcpRouterProvider === 'openai'
                ? 'gpt-4o-mini'
                : 'gemini-helium'
              : undefined,
        },
        apiKey: trimmedKey,
        rememberOnDevice: rememberBotKey,
        participantIds: selectedIds,
        mcpTools: botProvider === 'mcp' ? mcpTools : undefined,
        mcpRouterApiKey:
          botProvider === 'mcp' && mcpRouterProvider && mcpRouterApiKey.trim()
            ? mcpRouterApiKey.trim()
            : undefined,
      });
      setBotName('');
      setBotApiKey('');
      setBotEndpoint('');
      setBotSystemPrompt('');
      setCustomModel('');
      setMcpTools([]);
      setMcpTestMsg(null);
      setMcpRouterProvider('');
      setMcpRouterApiKey('');
      setSelectedIds([]);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create AI Bot.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Start new chat"
      onClick={onClose}
    >
      <div
        className="modal-enter w-full max-w-lg max-h-[88vh] flex flex-col rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] dark:border-white/[0.08] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-subtle)] dark:border-white/[0.08]">
          <h2 className="font-display font-semibold text-base text-[var(--text-primary)] dark:text-[var(--text-primary)]">
            New conversation
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="h-9 w-9 rounded-lg flex items-center justify-center text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] transition-colors"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="px-5 pt-3 border-b border-[var(--border-subtle)] dark:border-white/[0.08] flex items-center gap-5 overflow-x-auto relay-scroll shrink-0">
          <button
            type="button"
            onClick={() => {
              setTab('direct');
              setError(null);
            }}
            className={`pb-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              tab === 'direct'
                ? 'border-[var(--accent-primary)] dark:border-[var(--accent-primary)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)]'
                : 'border-transparent text-[var(--text-muted)] dark:text-[var(--text-secondary)]'
            }`}
          >
            Direct
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('group');
              setError(null);
            }}
            className={`pb-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              tab === 'group'
                ? 'border-[var(--accent-primary)] dark:border-[var(--accent-primary)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)]'
                : 'border-transparent text-[var(--text-muted)] dark:text-[var(--text-secondary)]'
            }`}
          >
            Group
          </button>
          {onCreateRss && (
            <button
              type="button"
              onClick={() => {
                setTab('rss');
                setError(null);
              }}
              className={`pb-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                tab === 'rss'
                  ? 'border-[var(--accent-primary)] dark:border-[var(--accent-primary)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)]'
                  : 'border-transparent text-[var(--text-muted)] dark:text-[var(--text-secondary)]'
              }`}
            >
              <Rss className="h-3.5 w-3.5" />
              RSS Feed
            </button>
          )}
          {onCreateBot && (
            <button
              type="button"
              onClick={() => {
                setTab('bot');
                setError(null);
              }}
              className={`pb-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                tab === 'bot'
                  ? 'border-[var(--accent-primary)] dark:border-[var(--accent-primary)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)]'
                  : 'border-transparent text-[var(--text-muted)] dark:text-[var(--text-secondary)]'
              }`}
            >
              <Bot className="h-3.5 w-3.5" />
              AI Bot
            </button>
          )}
        </div>

        {tab === 'group' && (
          <form onSubmit={handleGroupSubmit} className="p-5 border-b border-[var(--border-subtle)] dark:border-white/[0.08] space-y-3">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 rounded-full bg-[var(--accent-soft)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                <Users className="h-5 w-5" />
              </div>
              <input
                type="text"
                required
                value={groupTitle}
                onChange={(e) => setGroupTitle(e.target.value)}
                placeholder="Group name"
                className="flex-1 px-3 py-2 text-sm rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] outline-none focus:ring-1 focus:ring-[var(--accent-primary)]/40 dark:focus:ring-[var(--accent-primary)]/40"
              />
            </div>
            <input
              type="text"
              value={groupDesc}
              onChange={(e) => setGroupDesc(e.target.value)}
              placeholder="Optional description"
              className="w-full px-3 py-2 text-xs rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] outline-none focus:ring-1 focus:ring-[var(--accent-primary)]/40 dark:focus:ring-[var(--accent-primary)]/40"
            />
            <div className="flex items-center justify-between pt-1">
              <span className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] tabular-nums">
                {selectedIds.length} member{selectedIds.length === 1 ? '' : 's'} selected
              </span>
              <button
                type="submit"
                disabled={submitting || !groupTitle.trim()}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[var(--accent-primary)] hover:opacity-90 dark:bg-[var(--accent-primary)] dark:hover:opacity-90 text-white dark:text-[var(--accent-primary-ink)] disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Create group
              </button>
            </div>
          </form>
        )}

        {tab === 'rss' && onCreateRss && (
          <form onSubmit={handleRssSubmit} className="p-5 border-b border-[var(--border-subtle)] dark:border-white/[0.08] space-y-3">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Rss className="h-5 w-5" />
              </div>
              <input
                type="url"
                required
                value={rssUrl}
                onChange={(e) => setRssUrl(e.target.value)}
                placeholder="https://example.com/rss.xml"
                className="flex-1 px-3 py-2 text-sm rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] outline-none focus:ring-1 focus:ring-amber-500"
              />
            </div>
            <input
              type="text"
              value={rssTitle}
              onChange={(e) => setRssTitle(e.target.value)}
              placeholder="Optional feed name (auto-detected from RSS)"
              className="w-full px-3 py-2 text-xs rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] outline-none focus:ring-1 focus:ring-amber-500"
            />
            <div className="flex flex-wrap gap-1.5">
              {RSS_PRESETS.map((preset) => (
                <button
                  key={preset.url}
                  type="button"
                  onClick={() => {
                    setRssUrl(preset.url);
                    setRssTitle(preset.name);
                    setError(null);
                  }}
                  className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:bg-amber-500/15 hover:text-amber-700 dark:hover:text-amber-300 transition-colors"
                >
                  {preset.name}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between pt-1">
              <span className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] tabular-nums">
                {selectedIds.length === 0
                  ? 'Solo RSS bot chat'
                  : `${selectedIds.length} member${selectedIds.length === 1 ? '' : 's'} invited`}
              </span>
              <button
                type="submit"
                disabled={submitting || !rssUrl.trim()}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {submitting ? 'Fetching...' : 'Create RSS feed'}
              </button>
            </div>
          </form>
        )}

        {tab === 'bot' && onCreateBot && (
          <form
            onSubmit={handleBotSubmit}
            className="p-5 border-b border-[var(--border-subtle)] dark:border-white/[0.08] space-y-3 overflow-y-auto max-h-[54vh] relay-scroll shrink-0"
          >
            {/* Provider Selector */}
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[var(--bg-elevated)] dark:bg-[var(--bg-canvas)] border border-[var(--border-subtle)]/70 dark:border-white/[0.06]">
              {(
                [
                  { id: 'gemini', label: 'Gemini' },
                  { id: 'openai', label: 'ChatGPT' },
                  { id: 'mcp', label: 'MCP' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSelectBotProvider(opt.id)}
                  className={`h-8 rounded-lg text-xs font-semibold transition-colors ${
                    botProvider === opt.id
                      ? 'bg-[var(--bg-elevated)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)] shadow-sm'
                      : 'text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:text-[var(--text-primary)] dark:hover:text-[var(--text-primary)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                <Bot className="h-5 w-5" />
              </div>
              <input
                type="text"
                value={botName}
                onChange={(e) => setBotName(e.target.value)}
                placeholder={
                  botProvider === 'gemini'
                    ? 'Bot name (e.g. Gemini Assistant)'
                    : botProvider === 'openai'
                      ? 'Bot name (e.g. ChatGPT Helper)'
                      : 'Bot name (e.g. MCP Tools)'
                }
                className="flex-1 px-3 py-2 text-sm rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] outline-none focus:ring-1 focus:ring-[var(--accent-primary)]/40 dark:focus:ring-[var(--accent-primary)]/40"
              />
            </div>

            {/* MCP Endpoint URL + Test */}
            {botProvider === 'mcp' && (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <input
                    type="url"
                    required
                    value={botEndpoint}
                    onChange={(e) => {
                      setBotEndpoint(e.target.value);
                      setMcpTestMsg(null);
                    }}
                    placeholder="https://your-mcp-server.example.com/mcp"
                    className="flex-1 px-3 py-2 text-xs rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] outline-none focus:ring-1 focus:ring-[var(--accent-primary)]/40 dark:focus:ring-[var(--accent-primary)]/40 font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleTestMcp}
                    disabled={testingMcp || !botEndpoint.trim()}
                    className="h-9 px-3 rounded-lg bg-[#1F2937] dark:bg-white/[0.08] hover:bg-[#374151] dark:hover:bg-white/[0.14] text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50 shrink-0"
                  >
                    {testingMcp ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wrench className="h-3.5 w-3.5" />}
                    Test
                  </button>
                </div>
                {mcpTestMsg && (
                  <p className="text-[11px] text-[#059669] dark:text-[#10B981] font-medium">{mcpTestMsg}</p>
                )}
                {mcpTools.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {mcpTools.slice(0, 8).map((tool) => (
                      <span
                        key={tool.name}
                        className="px-2 py-0.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)] text-[10.5px] font-mono"
                      >
                        {tool.name}
                      </span>
                    ))}
                    {mcpTools.length > 8 && (
                      <span className="text-[10.5px] text-[var(--text-muted)] dark:text-[var(--text-secondary)] self-center">
                        +{mcpTools.length - 8} more
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* API Key / Token */}
            <div className="space-y-1.5">
              <div className="relative">
                <input
                  type={showBotKey ? 'text' : 'password'}
                  required={botProvider !== 'mcp'}
                  value={botApiKey}
                  onChange={(e) => setBotApiKey(e.target.value)}
                  autoComplete="off"
                  placeholder={
                    botProvider === 'gemini'
                      ? 'Gemini API key'
                      : botProvider === 'openai'
                        ? 'OpenAI / ChatGPT API key (sk-...)'
                        : 'Optional Bearer token / API key'
                  }
                  className="w-full pl-3 pr-9 py-2 text-xs rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] outline-none focus:ring-1 focus:ring-[var(--accent-primary)]/40 dark:focus:ring-[var(--accent-primary)]/40 font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowBotKey((v) => !v)}
                  aria-label={showBotKey ? 'Hide key' : 'Show key'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 h-6 w-6 rounded flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] dark:hover:text-[var(--text-primary)]"
                >
                  {showBotKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#059669] dark:text-[#10B981] shrink-0" />
                  Device-only key, never saved in chat DB
                </span>
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none shrink-0">
                  <input
                    type="checkbox"
                    checked={rememberBotKey}
                    onChange={(e) => setRememberBotKey(e.target.checked)}
                    className="rounded accent-[#0284C7] dark:accent-[#00F2FE]"
                  />
                  <span>Remember</span>
                </label>
              </div>
            </div>

            {/* Model Picker (Gemini & OpenAI) */}
            {botProvider !== 'mcp' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={botModel}
                  onChange={(e) => {
                    setBotModel(e.target.value);
                    setCustomModel('');
                  }}
                  className="px-2.5 py-2 text-xs rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] outline-none"
                >
                  {(botProvider === 'gemini' ? GEMINI_MODEL_OPTIONS : OPENAI_MODEL_OPTIONS).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={customModel}
                  onChange={(e) => setCustomModel(e.target.value)}
                  placeholder="Or custom model ID"
                  className="px-3 py-2 text-xs rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] outline-none font-mono"
                />
              </div>
            )}

            {/* Advanced Options Toggle */}
            <button
              type="button"
              onClick={() => setShowAdvancedBot((v) => !v)}
              className="text-[11px] font-medium text-[var(--accent-primary)] dark:text-[var(--accent-primary)] hover:underline"
            >
              {showAdvancedBot ? 'Hide advanced options' : 'Advanced options (system prompt, custom URL)'}
            </button>

            {showAdvancedBot && (
              <div className="space-y-2.5 pt-1">
                {botProvider === 'openai' && (
                  <input
                    type="url"
                    value={botEndpoint}
                    onChange={(e) => setBotEndpoint(e.target.value)}
                    placeholder="Custom base URL (default https://api.openai.com/v1)"
                    className="w-full px-3 py-2 text-xs rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] outline-none font-mono"
                  />
                )}
                {botProvider === 'mcp' && (
                  <div className="space-y-1.5 rounded-xl bg-[var(--bg-elevated)]/70 dark:bg-[var(--bg-canvas)]/70 p-2.5 border border-[var(--border-subtle)]/70 dark:border-white/[0.06]">
                    <p className="text-[11px] text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">
                      Optional AI router to automatically pick &amp; run MCP tools from plain chat:
                    </p>
                    <div className="grid grid-cols-[110px_1fr] gap-2">
                      <select
                        value={mcpRouterProvider}
                        onChange={(e) => setMcpRouterProvider(e.target.value as '' | 'gemini' | 'openai')}
                        className="px-2 py-1.5 text-xs rounded-lg bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] outline-none"
                      >
                        <option value="">None</option>
                        <option value="gemini">Gemini</option>
                        <option value="openai">OpenAI</option>
                      </select>
                      <input
                        type="password"
                        value={mcpRouterApiKey}
                        onChange={(e) => setMcpRouterApiKey(e.target.value)}
                        disabled={!mcpRouterProvider}
                        placeholder="Router model API key"
                        autoComplete="off"
                        className="px-2.5 py-1.5 text-xs rounded-lg bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] outline-none disabled:opacity-40 font-mono"
                      />
                    </div>
                  </div>
                )}
                <textarea
                  value={botSystemPrompt}
                  onChange={(e) => setBotSystemPrompt(e.target.value)}
                  rows={2}
                  placeholder="Optional system prompt (persona, tone, or instructions)"
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] outline-none resize-none"
                />
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              <span className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] tabular-nums">
                {selectedIds.length === 0
                  ? 'Solo AI bot chat'
                  : `${selectedIds.length} member${selectedIds.length === 1 ? '' : 's'} invited`}
              </span>
              <button
                type="submit"
                disabled={
                  submitting ||
                  (botProvider === 'mcp' ? !botEndpoint.trim() : !botApiKey.trim())
                }
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[var(--accent-primary)] hover:opacity-90 dark:bg-[var(--accent-primary)] dark:hover:opacity-90 text-white dark:text-[var(--accent-primary-ink)] disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {submitting ? 'Creating...' : 'Create AI bot'}
              </button>
            </div>
          </form>
        )}

        <div className="px-5 py-3 border-b border-[var(--border-subtle)] dark:border-white/[0.08]">
          <div className="relative">
            <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] dark:text-[var(--text-secondary)]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name, mobile number, or email"
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] placeholder-[#6E7781] dark:placeholder-[#6E7681] outline-none"
            />
          </div>
        </div>

        {error && (
          <div className="px-5 pt-3 text-xs text-red-600 dark:text-red-400">{error}</div>
        )}

        <div className="flex-1 overflow-y-auto relay-scroll divide-y divide-[var(--border-subtle)] dark:divide-white/[0.06]">
          {filtered.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)]">
                {others.length === 0 ? 'No other users yet' : 'No matching contacts'}
              </p>
              <p className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] leading-relaxed">
                {others.length === 0
                  ? 'Open this app in another browser tab or sign up a second account to start messaging in real time.'
                  : 'Try searching a different name or email address.'}
              </p>
              {tab === 'direct' && (
                <button
                  type="button"
                  onClick={() => handleDirect(currentUserId)}
                  className="mt-3 px-3.5 py-2 text-xs font-medium rounded-lg bg-[var(--accent-soft)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)] hover:opacity-90 transition-colors"
                >
                  Message yourself (Saved Notes)
                </button>
              )}
            </div>
          ) : (
            filtered.map((person) => {
              const selected = selectedIds.includes(person.id);
              return (
                <button
                  key={person.id}
                  type="button"
                  disabled={submitting}
                  onClick={() => (tab === 'direct' ? handleDirect(person.id) : toggleMember(person.id))}
                  className="w-full px-5 py-3 flex items-center gap-3.5 hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] transition-colors text-left"
                >
                  <Avatar
                    name={person.name}
                    seed={person.id}
                    src={person.avatarUrl}
                    size="md"
                    isOnline={person.isOnline}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate">
                      {person.name}
                    </div>
                    <div className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] truncate">
                      {person.phone || person.email || person.about}
                    </div>
                  </div>
                  {tab !== 'direct' && (
                    <div
                      className={`h-5 w-5 rounded-full flex items-center justify-center border transition-colors ${
                        selected
                          ? 'bg-[var(--accent-primary)] dark:bg-[var(--accent-primary)] border-[var(--accent-primary)] dark:border-[var(--accent-primary)] text-white dark:text-[var(--accent-primary-ink)]'
                          : 'border-[#AEB6BC] dark:border-[#4B5A63]'
                      }`}
                    >
                      {selected && <Check className="h-3 w-3" />}
                    </div>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
