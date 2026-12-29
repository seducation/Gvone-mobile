import type { BotProvider, McpToolSummary } from '../types/chat';

const SESSION_KEY_PREFIX = 'relay_bot_key_v1_';
const LOCAL_KEY_PREFIX = 'relay_bot_key_local_v1_';
const ROUTER_SESSION_PREFIX = 'relay_bot_router_key_v1_';
const ROUTER_LOCAL_PREFIX = 'relay_bot_router_local_v1_';
const TOOLS_CACHE_PREFIX = 'relay_bot_tools_v1_';

// In-memory cache so keys never need to leave the user's device or touch the shared database
const memoryKeys = new Map<string, string>();
const memoryRouterKeys = new Map<string, string>();
const memoryTools = new Map<string, McpToolSummary[]>();

export function saveBotKey(conversationId: string, apiKey: string, rememberOnDevice: boolean): void {
  const trimmed = apiKey.trim();
  if (!conversationId) return;
  if (!trimmed) {
    removeBotKey(conversationId);
    return;
  }
  memoryKeys.set(conversationId, trimmed);
  try {
    if (rememberOnDevice) {
      localStorage.setItem(`${LOCAL_KEY_PREFIX}${conversationId}`, trimmed);
      sessionStorage.removeItem(`${SESSION_KEY_PREFIX}${conversationId}`);
    } else {
      sessionStorage.setItem(`${SESSION_KEY_PREFIX}${conversationId}`, trimmed);
      localStorage.removeItem(`${LOCAL_KEY_PREFIX}${conversationId}`);
    }
  } catch {
    // Ignore storage quota / privacy mode failures
  }
}

export function loadBotKey(conversationId: string): string {
  if (!conversationId) return '';
  const mem = memoryKeys.get(conversationId);
  if (mem) return mem;
  try {
    const sess = sessionStorage.getItem(`${SESSION_KEY_PREFIX}${conversationId}`);
    if (sess) {
      memoryKeys.set(conversationId, sess);
      return sess;
    }
    const local = localStorage.getItem(`${LOCAL_KEY_PREFIX}${conversationId}`);
    if (local) {
      memoryKeys.set(conversationId, local);
      return local;
    }
  } catch {
    // Ignore
  }
  return '';
}

export function isBotKeyRemembered(conversationId: string): boolean {
  try {
    return Boolean(localStorage.getItem(`${LOCAL_KEY_PREFIX}${conversationId}`));
  } catch {
    return false;
  }
}

export function removeBotKey(conversationId: string): void {
  memoryKeys.delete(conversationId);
  try {
    sessionStorage.removeItem(`${SESSION_KEY_PREFIX}${conversationId}`);
    localStorage.removeItem(`${LOCAL_KEY_PREFIX}${conversationId}`);
  } catch {
    // Ignore
  }
}

export function saveBotRouterKey(conversationId: string, apiKey: string, rememberOnDevice: boolean): void {
  const trimmed = apiKey.trim();
  if (!conversationId) return;
  if (!trimmed) {
    memoryRouterKeys.delete(conversationId);
    try {
      sessionStorage.removeItem(`${ROUTER_SESSION_PREFIX}${conversationId}`);
      localStorage.removeItem(`${ROUTER_LOCAL_PREFIX}${conversationId}`);
    } catch {
      // Ignore
    }
    return;
  }
  memoryRouterKeys.set(conversationId, trimmed);
  try {
    if (rememberOnDevice) {
      localStorage.setItem(`${ROUTER_LOCAL_PREFIX}${conversationId}`, trimmed);
      sessionStorage.removeItem(`${ROUTER_SESSION_PREFIX}${conversationId}`);
    } else {
      sessionStorage.setItem(`${ROUTER_SESSION_PREFIX}${conversationId}`, trimmed);
      localStorage.removeItem(`${ROUTER_LOCAL_PREFIX}${conversationId}`);
    }
  } catch {
    // Ignore
  }
}

export function loadBotRouterKey(conversationId: string): string {
  if (!conversationId) return '';
  const mem = memoryRouterKeys.get(conversationId);
  if (mem) return mem;
  try {
    const sess = sessionStorage.getItem(`${ROUTER_SESSION_PREFIX}${conversationId}`);
    if (sess) {
      memoryRouterKeys.set(conversationId, sess);
      return sess;
    }
    const local = localStorage.getItem(`${ROUTER_LOCAL_PREFIX}${conversationId}`);
    if (local) {
      memoryRouterKeys.set(conversationId, local);
      return local;
    }
  } catch {
    // Ignore
  }
  return '';
}

export function saveCachedMcpTools(conversationId: string, tools: McpToolSummary[]): void {
  memoryTools.set(conversationId, tools);
  try {
    sessionStorage.setItem(`${TOOLS_CACHE_PREFIX}${conversationId}`, JSON.stringify(tools));
  } catch {
    // Ignore
  }
}

export function loadCachedMcpTools(conversationId: string): McpToolSummary[] {
  const mem = memoryTools.get(conversationId);
  if (mem) return mem;
  try {
    const raw = sessionStorage.getItem(`${TOOLS_CACHE_PREFIX}${conversationId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        memoryTools.set(conversationId, parsed);
        return parsed;
      }
    }
  } catch {
    // Ignore
  }
  return [];
}

export interface BotHistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface BotChatResponse {
  text: string;
  model?: string;
  toolName?: string;
  tools?: McpToolSummary[];
}

export async function fetchMcpTools(input: {
  endpoint: string;
  apiKey?: string;
}): Promise<{ serverName?: string; tools: McpToolSummary[] }> {
  const endpoint = input.endpoint.trim();
  if (!/^https?:\/\/.+/i.test(endpoint)) {
    throw new Error('Enter a valid http:// or https:// MCP server URL.');
  }
  const res = await fetch('/api/bot/mcp/tools', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      endpoint,
      apiKey: input.apiKey?.trim() || undefined,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data?.error === 'string' ? data.error : 'Could not connect to MCP server.');
  }
  return {
    serverName: typeof data?.serverName === 'string' ? data.serverName : undefined,
    tools: Array.isArray(data?.tools) ? data.tools : [],
  };
}

export async function sendBotChat(input: {
  provider: BotProvider;
  apiKey?: string;
  model?: string;
  endpoint?: string;
  systemPrompt?: string;
  messages: BotHistoryTurn[];
  toolCall?: { name: string; arguments: Record<string, unknown> };
  mcpRouterProvider?: 'gemini' | 'openai';
  mcpRouterApiKey?: string;
  mcpRouterModel?: string;
}): Promise<BotChatResponse> {
  const res = await fetch('/api/bot/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data?.error === 'string' ? data.error : 'Bot request failed.');
  }
  return {
    text: String(data?.text || ''),
    model: typeof data?.model === 'string' ? data.model : undefined,
    toolName: typeof data?.toolName === 'string' ? data.toolName : undefined,
    tools: Array.isArray(data?.tools) ? data.tools : undefined,
  };
}
