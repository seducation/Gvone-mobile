import type {
  ChatConversation,
  ChatMessage,
  ChatUser,
  MessageAttachment,
  ProfilePost,
  ScheduledMessage,
  TransportMode,
  UserStatus,
} from '../types/chat';

const DB_NAME = 'gvone_offline_cache_v1';
const DB_VERSION = 1;
const STORE_NAME = 'snapshots';
const LS_PREFIX = 'gvone_offline_snapshot_v1_';
const MAX_CACHED_MESSAGES = 2500;
const MAX_CACHED_POSTS = 300;

export interface OfflineOutboxMessage {
  clientId: string;
  conversationId: string;
  text: string;
  type: 'text';
  attachment?: MessageAttachment;
  replyToId?: string;
  replyPreview?: string;
  replySenderName?: string;
  deleteAfterViewing?: boolean;
  createdAt: string;
}

export interface OfflineSnapshot {
  version: 1;
  scope: string;
  savedAt: string;
  user: ChatUser;
  profiles: ChatUser[];
  conversations: ChatConversation[];
  messages: ChatMessage[];
  profilePosts: ProfilePost[];
  statuses: UserStatus[];
  scheduledMessages: ScheduledMessage[];
  followedThreadIds: string[];
  activeConversationId: string | null;
  outbox: OfflineOutboxMessage[];
}

export function getOfflineScope(mode: TransportMode, projectId?: string): string {
  if (mode === 'appwrite') {
    const clean = (projectId || 'default').trim().replace(/[^a-zA-Z0-9._-]/g, '_');
    return `appwrite:${clean || 'default'}`;
  }
  return 'local';
}

export function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  if (!err) return false;
  const code =
    typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'number'
      ? (err as { code: number }).code
      : undefined;
  if (code === 0 || (code !== undefined && code >= 500)) {
    return true;
  }
  if (err instanceof TypeError) {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err);
  return /failed to fetch|networkerror|network request failed|load failed|timeout|timed out|could not connect|websocket|offline|econnrefused|aborted|fetch failed/i.test(
    msg
  );
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'scope' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
      req.onblocked = () => resolve(null);
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });
  return dbPromise;
}

function trimSnapshot(snapshot: OfflineSnapshot): OfflineSnapshot {
  const messages =
    snapshot.messages.length > MAX_CACHED_MESSAGES
      ? snapshot.messages.slice(-MAX_CACHED_MESSAGES)
      : snapshot.messages;
  const profilePosts =
    snapshot.profilePosts.length > MAX_CACHED_POSTS
      ? snapshot.profilePosts.slice(0, MAX_CACHED_POSTS)
      : snapshot.profilePosts;
  const now = Date.now();
  const statuses = snapshot.statuses.filter((s) => {
    const exp = new Date(s.expiresAt).getTime();
    return Number.isFinite(exp) ? exp > now : true;
  });
  return {
    ...snapshot,
    messages,
    profilePosts,
    statuses,
  };
}

function readLocalStorageFallback(scope: string): OfflineSnapshot | null {
  try {
    const raw = localStorage.getItem(`${LS_PREFIX}${scope}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OfflineSnapshot>;
    if (!parsed || parsed.version !== 1 || !parsed.user?.id) return null;
    return {
      version: 1,
      scope,
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : new Date().toISOString(),
      user: parsed.user,
      profiles: Array.isArray(parsed.profiles) ? parsed.profiles : [],
      conversations: Array.isArray(parsed.conversations) ? parsed.conversations : [],
      messages: Array.isArray(parsed.messages) ? parsed.messages : [],
      profilePosts: Array.isArray(parsed.profilePosts) ? parsed.profilePosts : [],
      statuses: Array.isArray(parsed.statuses) ? parsed.statuses : [],
      scheduledMessages: Array.isArray(parsed.scheduledMessages) ? parsed.scheduledMessages : [],
      followedThreadIds: Array.isArray(parsed.followedThreadIds) ? parsed.followedThreadIds : [],
      activeConversationId:
        typeof parsed.activeConversationId === 'string' ? parsed.activeConversationId : null,
      outbox: Array.isArray(parsed.outbox) ? parsed.outbox : [],
    };
  } catch {
    return null;
  }
}

function writeLocalStorageFallback(snapshot: OfflineSnapshot): void {
  try {
    const trimmed = trimSnapshot(snapshot);
    localStorage.setItem(`${LS_PREFIX}${snapshot.scope}`, JSON.stringify(trimmed));
  } catch {
    // Quota exceeded — ignore fallback write failure
  }
}

export async function loadOfflineSnapshot(scope: string): Promise<OfflineSnapshot | null> {
  const db = await openDb();
  if (db) {
    try {
      const result = await new Promise<OfflineSnapshot | null>((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(scope);
        req.onsuccess = () => {
          const val = req.result as Partial<OfflineSnapshot> | undefined;
          if (!val || val.version !== 1 || !val.user?.id) {
            resolve(null);
            return;
          }
          resolve({
            version: 1,
            scope,
            savedAt: typeof val.savedAt === 'string' ? val.savedAt : new Date().toISOString(),
            user: val.user,
            profiles: Array.isArray(val.profiles) ? val.profiles : [],
            conversations: Array.isArray(val.conversations) ? val.conversations : [],
            messages: Array.isArray(val.messages) ? val.messages : [],
            profilePosts: Array.isArray(val.profilePosts) ? val.profilePosts : [],
            statuses: Array.isArray(val.statuses) ? val.statuses : [],
            scheduledMessages: Array.isArray(val.scheduledMessages) ? val.scheduledMessages : [],
            followedThreadIds: Array.isArray(val.followedThreadIds) ? val.followedThreadIds : [],
            activeConversationId:
              typeof val.activeConversationId === 'string' ? val.activeConversationId : null,
            outbox: Array.isArray(val.outbox) ? val.outbox : [],
          });
        };
        req.onerror = () => resolve(null);
      });
      if (result) return result;
    } catch {
      // Fall through to localStorage fallback
    }
  }
  return readLocalStorageFallback(scope);
}

export async function saveOfflineSnapshot(snapshot: OfflineSnapshot): Promise<void> {
  const trimmed = trimSnapshot(snapshot);
  const db = await openDb();
  if (db) {
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.put(trimmed);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
      // Remove any stale fallback copy once IDB succeeds
      try {
        localStorage.removeItem(`${LS_PREFIX}${snapshot.scope}`);
      } catch {
        // Ignore
      }
      return;
    } catch {
      // Fall back to localStorage below
    }
  }
  writeLocalStorageFallback(trimmed);
}

export async function clearOfflineSnapshot(scope: string): Promise<void> {
  try {
    localStorage.removeItem(`${LS_PREFIX}${scope}`);
  } catch {
    // Ignore
  }
  const db = await openDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(scope);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    });
  } catch {
    // Ignore
  }
}

export function outboxItemToOptimisticMessage(
  item: OfflineOutboxMessage,
  user: ChatUser
): ChatMessage {
  return {
    id: item.clientId,
    conversationId: item.conversationId,
    senderId: user.id,
    senderName: user.name,
    text: item.text,
    type: 'text',
    attachment: item.attachment,
    replyToId: item.replyToId,
    replyPreview: item.replyPreview,
    replySenderName: item.replySenderName,
    reactions: {},
    readBy: [user.id],
    starredBy: [],
    edited: false,
    deleted: false,
    deleteAfterViewing: item.deleteAfterViewing,
    createdAt: item.createdAt,
    pending: true,
  };
}

export function mergeMessagesWithOutbox(
  serverMessages: ChatMessage[],
  outbox: OfflineOutboxMessage[],
  user: ChatUser
): ChatMessage[] {
  if (outbox.length === 0) return serverMessages;
  const serverIds = new Set(serverMessages.map((m) => m.id));
  const pendingExtras = outbox
    .filter((item) => !serverIds.has(item.clientId))
    .map((item) => outboxItemToOptimisticMessage(item, user));
  if (pendingExtras.length === 0) return serverMessages;
  return [...serverMessages, ...pendingExtras];
}
