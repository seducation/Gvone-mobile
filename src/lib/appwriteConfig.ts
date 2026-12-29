import type { AppwriteConfig, BotConversationConfig, BotProvider, ChatConversation, ChatUser } from '../types/chat';

const STORAGE_KEY = 'relay_appwrite_config_v1';
const THEME_KEY = 'relay_theme_v1';

export const DEFAULT_APPWRITE_CONFIG: AppwriteConfig = {
  endpoint: (import.meta.env.VITE_APPWRITE_ENDPOINT as string) || 'https://sgp.cloud.appwrite.io/v1',
  projectId: (import.meta.env.VITE_APPWRITE_PROJECT_ID as string) || '6b2d54340027d7bc34ca',
  databaseId: (import.meta.env.VITE_APPWRITE_DATABASE_ID as string) || '6b2d554100119298e2c9',
  profilesCollectionId: (import.meta.env.VITE_APPWRITE_PROFILES_COLLECTION_ID as string) || '6b2d5734003c6370977d',
  conversationsCollectionId: (import.meta.env.VITE_APPWRITE_CONVERSATIONS_COLLECTION_ID as string) || '6b2d6892001eb8bfdba2',
  messagesCollectionId: (import.meta.env.VITE_APPWRITE_MESSAGES_COLLECTION_ID as string) || '6b2d5a49001c82a4b494',
  bucketId: (import.meta.env.VITE_APPWRITE_BUCKET_ID as string) || '6b2d557a001d554f528c',
};

export const THREAD_KEY_PREFIX = 'thread:';

export function makeThreadDirectKey(parentConversationId: string): string {
  return `${THREAD_KEY_PREFIX}${parentConversationId}`;
}

export function getThreadParentId(conv: Pick<ChatConversation, 'directKey'>): string | null {
  if (!conv.directKey || !conv.directKey.startsWith(THREAD_KEY_PREFIX)) return null;
  const id = conv.directKey.slice(THREAD_KEY_PREFIX.length).trim();
  return id || null;
}

export function isThreadConversation(conv: Pick<ChatConversation, 'directKey'>): boolean {
  return getThreadParentId(conv) !== null;
}

export const RSS_KEY_PREFIX = 'rss';

export function isRssConversation(conv: Pick<ChatConversation, 'directKey' | 'description'>): boolean {
  const key = (conv.directKey || '').trim().toLowerCase();
  return key === RSS_KEY_PREFIX || key.startsWith(`${RSS_KEY_PREFIX}:`);
}

export function getRssFeedUrl(conv: Pick<ChatConversation, 'directKey' | 'description'>): string {
  const desc = (conv.description || '').trim();
  if (/^https?:\/\//i.test(desc)) return desc;
  const key = (conv.directKey || '').trim();
  if (key.toLowerCase().startsWith('rss:')) {
    const candidate = key.slice(4).trim();
    if (/^https?:\/\//i.test(candidate)) return candidate;
  }
  return '';
}

export function getRssHostLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return 'RSS Feed';
  }
}

export const RSS_PRESETS: { name: string; url: string }[] = [
  { name: 'Hacker News', url: 'https://hnrss.org/frontpage' },
  { name: 'BBC World', url: 'https://feeds.bbci.co.uk/news/world/rss.xml' },
  { name: 'The Verge', url: 'https://www.theverge.com/rss/index.xml' },
  { name: 'TechCrunch', url: 'https://techcrunch.com/feed/' },
  { name: 'NASA News', url: 'https://www.nasa.gov/rss/dyn/breaking_news.rss' },
];

export const BOT_KEY_PREFIX = 'bot';

export const GEMINI_MODEL_OPTIONS: { id: string; label: string }[] = [
  { id: 'gemini-helium', label: 'Gemini Helium (Fast & Smart)' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite (Lightest)' },
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon (Complex & Code)' },
  { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon (Deep Reasoning)' },
];

export const OPENAI_MODEL_OPTIONS: { id: string; label: string }[] = [
  { id: 'gpt-4o-mini', label: 'GPT-4o mini (Fast)' },
  { id: 'gpt-4o', label: 'GPT-4o (Flagship)' },
  { id: 'gpt-4.1-mini', label: 'GPT-4.1 mini' },
  { id: 'gpt-4.1', label: 'GPT-4.1' },
  { id: 'o3-mini', label: 'o3-mini (Reasoning)' },
];

export function isBotConversation(conv: Pick<ChatConversation, 'directKey'>): boolean {
  const key = (conv.directKey || '').trim().toLowerCase();
  return key === BOT_KEY_PREFIX || key.startsWith(`${BOT_KEY_PREFIX}:`);
}

export function serializeBotConfig(config: BotConversationConfig): string {
  const payload: BotConversationConfig = {
    provider: config.provider,
    botName: (config.botName || 'AI Bot').trim().slice(0, 80),
    model: config.model?.trim().slice(0, 80) || undefined,
    endpoint: config.endpoint?.trim().slice(0, 300) || undefined,
    systemPrompt: config.systemPrompt?.trim().slice(0, 1200) || undefined,
    mcpRouterProvider: config.mcpRouterProvider,
    mcpRouterModel: config.mcpRouterModel?.trim().slice(0, 80) || undefined,
  };
  return JSON.stringify(payload);
}

export function getBotConfig(
  conv: Pick<ChatConversation, 'directKey' | 'description' | 'title'>
): BotConversationConfig | null {
  if (!isBotConversation(conv)) return null;
  const rawDesc = (conv.description || '').trim();
  if (rawDesc.startsWith('{')) {
    try {
      const parsed = JSON.parse(rawDesc) as Partial<BotConversationConfig>;
      const provider: BotProvider =
        parsed.provider === 'openai' || parsed.provider === 'mcp' ? parsed.provider : 'gemini';
      return {
        provider,
        botName: (typeof parsed.botName === 'string' && parsed.botName.trim()) || conv.title || 'AI Bot',
        model: typeof parsed.model === 'string' ? parsed.model.trim() || undefined : undefined,
        endpoint: typeof parsed.endpoint === 'string' ? parsed.endpoint.trim() || undefined : undefined,
        systemPrompt: typeof parsed.systemPrompt === 'string' ? parsed.systemPrompt.trim() || undefined : undefined,
        mcpRouterProvider:
          parsed.mcpRouterProvider === 'gemini' || parsed.mcpRouterProvider === 'openai'
            ? parsed.mcpRouterProvider
            : undefined,
        mcpRouterModel:
          typeof parsed.mcpRouterModel === 'string' ? parsed.mcpRouterModel.trim() || undefined : undefined,
      };
    } catch {
      // Fallback below
    }
  }
  const key = (conv.directKey || '').trim().toLowerCase();
  const provider: BotProvider = key.includes('openai')
    ? 'openai'
    : key.includes('mcp')
      ? 'mcp'
      : 'gemini';
  return {
    provider,
    botName: conv.title || 'AI Bot',
    model: provider === 'gemini' ? 'gemini-helium' : provider === 'openai' ? 'gpt-4o-mini' : undefined,
  };
}

export function getBotProviderLabel(provider: BotProvider): string {
  if (provider === 'openai') return 'ChatGPT / OpenAI';
  if (provider === 'mcp') return 'MCP Server';
  return 'Gemini';
}

export function getBotHostLabel(url?: string): string {
  if (!url) return 'default API';
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return 'custom endpoint';
  }
}

export function loadAppwriteConfig(): AppwriteConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AppwriteConfig>;
      const cachedMsgId = (parsed.messagesCollectionId || '').trim();
      const cachedConvId = (parsed.conversationsCollectionId || '').trim();
      const resolvedMsgId =
        !cachedMsgId || cachedMsgId === 'messages' || cachedMsgId === 'message'
          ? DEFAULT_APPWRITE_CONFIG.messagesCollectionId
          : cachedMsgId;
      return {
        endpoint: (parsed.endpoint || DEFAULT_APPWRITE_CONFIG.endpoint).trim().replace(/\/$/, ''),
        projectId: (parsed.projectId || DEFAULT_APPWRITE_CONFIG.projectId).trim(),
        databaseId: (parsed.databaseId || DEFAULT_APPWRITE_CONFIG.databaseId).trim(),
        profilesCollectionId: (parsed.profilesCollectionId || DEFAULT_APPWRITE_CONFIG.profilesCollectionId).trim(),
        conversationsCollectionId: cachedConvId || DEFAULT_APPWRITE_CONFIG.conversationsCollectionId,
        messagesCollectionId: resolvedMsgId,
        bucketId: (parsed.bucketId || DEFAULT_APPWRITE_CONFIG.bucketId).trim(),
      };
    }
  } catch {
    // Ignore storage parse failures
  }
  return { ...DEFAULT_APPWRITE_CONFIG, endpoint: DEFAULT_APPWRITE_CONFIG.endpoint.replace(/\/$/, '') };
}

export function saveAppwriteConfig(config: AppwriteConfig): void {
  const normalized: AppwriteConfig = {
    endpoint: config.endpoint.trim().replace(/\/$/, ''),
    projectId: config.projectId.trim(),
    databaseId: config.databaseId.trim() || DEFAULT_APPWRITE_CONFIG.databaseId,
    profilesCollectionId: config.profilesCollectionId.trim() || DEFAULT_APPWRITE_CONFIG.profilesCollectionId,
    conversationsCollectionId: config.conversationsCollectionId.trim(),
    messagesCollectionId: config.messagesCollectionId.trim() || DEFAULT_APPWRITE_CONFIG.messagesCollectionId,
    bucketId: config.bucketId.trim(),
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
}

export function clearAppwriteConfig(): void {
  localStorage.removeItem(STORAGE_KEY);
}

export function isAppwriteConfigured(config: AppwriteConfig): boolean {
  return Boolean(
    config.endpoint &&
      config.projectId &&
      config.databaseId &&
      config.profilesCollectionId &&
      config.messagesCollectionId
  );
}

export function buildEnvSnippet(config: AppwriteConfig): string {
  return [
    `VITE_APPWRITE_ENDPOINT="${config.endpoint}"`,
    `VITE_APPWRITE_PROJECT_ID="${config.projectId || 'YOUR_PROJECT_ID'}"`,
    `VITE_APPWRITE_DATABASE_ID="${config.databaseId}"`,
    `VITE_APPWRITE_PROFILES_COLLECTION_ID="${config.profilesCollectionId}"`,
    `VITE_APPWRITE_CONVERSATIONS_COLLECTION_ID="${config.conversationsCollectionId}"`,
    `VITE_APPWRITE_MESSAGES_COLLECTION_ID="${config.messagesCollectionId}"`,
    `VITE_APPWRITE_BUCKET_ID="${config.bucketId}"`,
  ].join('\n');
}

export function loadStoredTheme(): 'light' | 'dark' {
  try {
    const val = localStorage.getItem(THEME_KEY);
    if (val === 'dark' || val === 'light') return val;
  } catch {
    // Default to dark
  }
  return 'dark';
}

export function saveStoredTheme(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Ignore
  }
}

const AVATAR_PALETTES = [
  'bg-[#0284C7] text-white',
  'bg-[#1B5E75] text-white',
  'bg-[#4E6B50] text-white',
  'bg-[#7D5A3E] text-white',
  'bg-[#4A5568] text-white',
  'bg-[#6D4C6B] text-white',
  'bg-[#2C6E63] text-white',
  'bg-[#5B6073] text-white',
];

const SENDER_NAME_COLORS = [
  'text-[#0284C7] dark:text-[#00C29A]',
  'text-[#1D6A8A] dark:text-[#5CB8E0]',
  'text-[#9A5B25] dark:text-[#E5A465]',
  'text-[#7E4A7C] dark:text-[#C88AC6]',
  'text-[#3D6E48] dark:text-[#7BC48B]',
  'text-[#A14545] dark:text-[#E38686]',
];

function hashString(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i++) {
    h = (h * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

export function getAvatarColorClass(seed: string): string {
  return AVATAR_PALETTES[hashString(seed || 'relay') % AVATAR_PALETTES.length];
}

export function getSenderNameColor(seed: string): string {
  return SENDER_NAME_COLORS[hashString(seed || 'user') % SENDER_NAME_COLORS.length];
}

export function getInitials(name: string): string {
  const parts = (name || '?').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function getConversationDisplay(
  conv: ChatConversation,
  currentUserId: string,
  profilesMap: Map<string, ChatUser>
): { title: string; subtitle: string; avatarUrl: string; peer?: ChatUser } {
  if (conv.type === 'group') {
    return {
      title: conv.title || 'Untitled group',
      subtitle: `${conv.participantIds.length} members`,
      avatarUrl: conv.avatarUrl,
    };
  }
  const peerId = conv.participantIds.find((id) => id !== currentUserId) || currentUserId;
  const peer = profilesMap.get(peerId);
  return {
    title: peer?.name || 'Unknown contact',
    subtitle: peer?.about || 'Available on Gvone',
    avatarUrl: peer?.avatarUrl || '',
    peer,
  };
}

export function formatTimeShort(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatSidebarTimestamp(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const todayKey = now.toDateString();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);

  if (d.toDateString() === todayKey) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  if (d.toDateString() === yesterday.toDateString()) {
    return 'Yesterday';
  }
  const diffDays = (now.getTime() - d.getTime()) / (1000 * 60 * 60 * 24);
  if (diffDays < 7) {
    return d.toLocaleDateString([], { weekday: 'short' });
  }
  return d.toLocaleDateString([], { month: 'numeric', day: 'numeric', year: '2-digit' });
}

export function formatDateDivider(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
}

export function formatLastSeen(iso?: string): string {
  if (!iso) return 'Offline';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Offline';
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return `Last seen today at ${timeStr}`;
  if (d.toDateString() === yesterday.toDateString()) return `Last seen yesterday at ${timeStr}`;
  return `Last seen ${d.toLocaleDateString([], { month: 'short', day: 'numeric' })} at ${timeStr}`;
}

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDuration(seconds?: number): string {
  if (!seconds || !Number.isFinite(seconds) || seconds < 0) return '0:00';
  const s = Math.floor(seconds);
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}
