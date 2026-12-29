import {
  Account,
  AppwriteException,
  Channel,
  Client,
  Databases,
  ID,
  Query,
  Storage,
  TablesDB,
  type Models,
} from 'appwrite';
import type {
  AppwriteConfig,
  ChatConversation,
  ChatMessage,
  ChatUser,
  MessageAttachment,
  ProfilePost,
  RealtimeCallbacks,
  StatusBgKey,
  UserStatus,
} from '../types/chat';
import type { AuthBootstrapResult, ChatAdapter, SendMessageInput } from './chatAdapter';

type AnyRecord = Models.Row & Record<string, any>;
const PROFILE_POSTS_CONV_ID = 'profile_posts';
const STATUSES_CONV_ID = 'user_statuses';
const CALL_SIGNAL_CONV_ID = 'rtc_call_signal';
const CALL_SIGNAL_TTL_MS = 55_000;
const STATUS_TTL_MS = 24 * 60 * 60 * 1000;

function safeParseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function parseStringArray(val: unknown): string[] {
  if (Array.isArray(val)) return val.map(String).filter(Boolean);
  if (typeof val === 'string' && val.trim()) {
    return val
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function extractStringTypeMismatchAttr(err: unknown): string | null {
  if (!(err instanceof AppwriteException)) return null;
  const match = err.message.match(/Attribute "([^"]+)" has invalid type.*valid string/i);
  return match ? match[1] : null;
}

function makeDirectKey(a: string, b: string): string {
  return [a, b].sort().join('__');
}

function makeDirectConversationId(a: string, b: string): string {
  const sorted = [a, b].sort();
  return `dm_${sorted[0].slice(0, 15)}_${sorted[1].slice(0, 15)}`;
}

function parseDirectParticipantsFromConvId(convId: string): [string, string] | null {
  if (convId.includes('__')) {
    const parts = convId.split('__').filter(Boolean);
    if (parts.length === 2) return [parts[0], parts[1]];
  }
  return null;
}

function mapProfile(doc: AnyRecord): ChatUser {
  return {
    id: String(doc.userId || doc.$id),
    name: String(doc.name || doc.username || doc.phone || doc.email?.split('@')[0] || 'User'),
    email: String(doc.email || ''),
    phone: String(doc.phone || ''),
    about: String(doc.about || doc.bio || 'Available on Gvone'),
    avatarUrl: String(doc.avatarUrl || doc.avatar || ''),
    isOnline: Boolean(doc.isOnline),
    lastSeen: String(doc.lastSeen || doc.$updatedAt || ''),
    profileDocId: doc.$id,
  };
}

function mapConversation(doc: AnyRecord): ChatConversation {
  return {
    id: doc.$id,
    type: doc.type === 'group' ? 'group' : 'direct',
    title: String(doc.title || ''),
    description: String(doc.description || ''),
    avatarUrl: String(doc.avatarUrl || ''),
    participantIds: parseStringArray(doc.participantIds),
    directKey: String(doc.directKey || ''),
    createdBy: String(doc.createdBy || ''),
    lastMessageText: String(doc.lastMessageText || ''),
    lastMessageSenderId: String(doc.lastMessageSenderId || ''),
    lastMessageAt: String(doc.lastMessageAt || doc.$createdAt || ''),
    lastMessageStatus:
      doc.lastMessageStatus === 'read' || doc.lastMessageStatus === 'delivered'
        ? doc.lastMessageStatus
        : 'sent',
    pinnedBy: parseStringArray(doc.pinnedBy),
    mutedBy: parseStringArray(doc.mutedBy),
    archivedBy: parseStringArray(doc.archivedBy),
    createdAt: String(doc.$createdAt || new Date().toISOString()),
  };
}

function splitReactionsAndMeta(raw: Record<string, any>): {
  reactions: Record<string, string[]>;
  deleteAfterViewing: boolean;
  expiredBy: string[];
  pinned: boolean;
  pinnedBy?: string;
  pinnedAt?: string;
  forwarded: boolean;
  forwardedFromName?: string;
} {
  const reactions: Record<string, string[]> = {};
  let deleteAfterViewing = true;
  let expiredBy: string[] = [];
  let pinned = false;
  let pinnedBy: string | undefined;
  let pinnedAt: string | undefined;
  let forwarded = false;
  let forwardedFromName: string | undefined;
  for (const [k, v] of Object.entries(raw || {})) {
    if (k === '__keep') {
      deleteAfterViewing = !v;
    } else if (k === '__expiredBy') {
      expiredBy = Array.isArray(v) ? v.map(String).filter(Boolean) : [];
    } else if (k === '__pin' && v && typeof v === 'object') {
      pinned = Boolean(v.pinned);
      pinnedBy = typeof v.by === 'string' ? v.by : undefined;
      pinnedAt = typeof v.at === 'string' ? v.at : undefined;
    } else if (k === '__fwd' && v && typeof v === 'object') {
      forwarded = Boolean(v.forwarded);
      forwardedFromName = typeof v.from === 'string' ? v.from : undefined;
    } else if (Array.isArray(v)) {
      reactions[k] = v.map(String).filter(Boolean);
    }
  }
  return { reactions, deleteAfterViewing, expiredBy, pinned, pinnedBy, pinnedAt, forwarded, forwardedFromName };
}

function mapMessage(doc: AnyRecord): ChatMessage {
  const parsedAttachment = safeParseJson<MessageAttachment | undefined>(doc.attachmentJson, undefined);
  const directConvId =
    doc.conversationId ||
    (doc.senderId && doc.receiverId ? makeDirectKey(String(doc.senderId), String(doc.receiverId)) : 'general');
  const rawReactions = safeParseJson<Record<string, any>>(doc.reactionsJson, {});
  const { reactions, deleteAfterViewing, expiredBy, pinned, pinnedBy, pinnedAt, forwarded, forwardedFromName } =
    splitReactionsAndMeta(rawReactions);
  const hasAttachment = Boolean(
    parsedAttachment &&
      (parsedAttachment.url ||
        parsedAttachment.snap?.isSnap ||
        parsedAttachment.rss?.isRss ||
        parsedAttachment.bot?.isBot ||
        parsedAttachment.poll?.isPoll ||
        parsedAttachment.database?.isDatabase ||
        parsedAttachment.notionBlock?.isContent ||
        parsedAttachment.call?.isCall)
  );
  const type: ChatMessage['type'] =
    doc.type === 'image' || doc.type === 'file' || doc.type === 'audio' ? doc.type : 'text';
  return {
    id: doc.$id,
    conversationId: String(directConvId),
    senderId: String(doc.senderId || ''),
    senderName: String(doc.senderName || 'User'),
    text: String(doc.text || doc.body || doc.content || ''),
    type,
    attachment: hasAttachment ? parsedAttachment : undefined,
    replyToId: doc.replyToId ? String(doc.replyToId) : undefined,
    replyPreview: doc.replyPreview ? String(doc.replyPreview) : undefined,
    replySenderName: doc.replySenderName ? String(doc.replySenderName) : undefined,
    reactions,
    readBy: parseStringArray(doc.readBy),
    starredBy: parseStringArray(doc.starredBy),
    edited: Boolean(doc.edited),
    deleted: Boolean(doc.deleted),
    deleteAfterViewing: type === 'text' ? deleteAfterViewing : false,
    expiredBy,
    pinned,
    pinnedBy,
    pinnedAt,
    forwarded: forwarded || undefined,
    forwardedFromName: forwarded ? forwardedFromName : undefined,
    createdAt: String(doc.createdAt || doc.$createdAt || new Date().toISOString()),
  };
}

function mapProfilePost(doc: AnyRecord): ProfilePost {
  const parsedMedia = safeParseJson<MessageAttachment | undefined>(doc.attachmentJson, undefined);
  const reactions = safeParseJson<Record<string, string[]>>(doc.reactionsJson, {});
  const likes = Array.isArray(reactions.like) ? reactions.like.map(String).filter(Boolean) : [];
  return {
    id: doc.$id,
    authorId: String(doc.senderId || ''),
    authorName: String(doc.senderName || 'User'),
    caption: String(doc.text || ''),
    media: parsedMedia && parsedMedia.url ? parsedMedia : undefined,
    likes,
    createdAt: String(doc.createdAt || doc.$createdAt || new Date().toISOString()),
  };
}

function mapUserStatus(doc: AnyRecord): UserStatus {
  const parsedMedia = safeParseJson<MessageAttachment | undefined>(doc.attachmentJson, undefined);
  const reactions = safeParseJson<Record<string, string[]>>(doc.reactionsJson, {});
  const likes = Array.isArray(reactions.like) ? reactions.like.map(String).filter(Boolean) : [];
  const viewedBy = parseStringArray(doc.readBy);
  const createdAt = String(doc.createdAt || doc.$createdAt || new Date().toISOString());
  const createdMs = new Date(createdAt).getTime();
  const expiresAt = new Date(
    (Number.isFinite(createdMs) ? createdMs : Date.now()) + STATUS_TTL_MS
  ).toISOString();
  const rawBg = String(doc.replyPreview || 'obsidian') as StatusBgKey;
  return {
    id: doc.$id,
    authorId: String(doc.senderId || ''),
    authorName: String(doc.senderName || 'User'),
    caption: String(doc.text || ''),
    media: parsedMedia && parsedMedia.url ? parsedMedia : undefined,
    bgColor: rawBg || 'obsidian',
    viewedBy,
    likes,
    createdAt,
    expiresAt,
  };
}

function previewText(input: { type: string; text: string; attachment?: MessageAttachment; deleted?: boolean }): string {
  if (input.deleted) return 'This message was deleted';
  if (input.attachment?.snap?.isSnap) {
    return input.attachment.snap.mediaKind === 'video' ? 'Snap video' : 'Snap photo';
  }
  if (input.attachment?.rss?.isRss) {
    return input.attachment.rss.title || input.text || 'New RSS article';
  }
  if (input.attachment?.bot?.isBot) {
    return input.text.slice(0, 120) || `${input.attachment.bot.botName} replied`;
  }
  if (input.attachment?.poll?.isPoll) {
    return `Poll: ${input.attachment.poll.question}`.slice(0, 120);
  }
  if (input.attachment?.database?.isDatabase) {
    return `Database: ${input.attachment.database.title}`.slice(0, 120);
  }
  if (input.attachment?.call?.isCall) {
    const label = input.attachment.call.callType === 'video' ? 'Video call' : 'Voice call';
    if (input.attachment.call.status === 'missed') return `Missed ${label.toLowerCase()}`;
    if (input.attachment.call.status === 'declined') return `Declined ${label.toLowerCase()}`;
    if (input.attachment.call.status === 'canceled') return `Canceled ${label.toLowerCase()}`;
    return label;
  }
  if (input.type === 'image') return input.text ? `Photo · ${input.text}` : 'Photo';
  if (input.type === 'audio') return 'Voice message';
  if (input.type === 'file') return input.attachment?.name || 'Document';
  return input.text;
}

function currentHostname(): string {
  try {
    return window.location.hostname;
  } catch {
    return '';
  }
}

function isOriginOrFetchError(err: unknown): boolean {
  if (err instanceof AppwriteException) {
    return err.code === 403 && (err.type === 'general_unknown_origin' || /invalid origin|web platform/i.test(err.message));
  }
  const msg = err instanceof Error ? err.message : String(err);
  return /failed to fetch|networkerror|load failed|cors|invalid origin/i.test(msg);
}

function friendlyAppwriteError(err: unknown, context?: string): Error {
  if (isOriginOrFetchError(err)) {
    const host = currentHostname();
    return new Error(
      `Origin blocked by Appwrite (CORS). In your Appwrite Console, open Overview → Platforms → Add Platform → Web and register hostname: ${host}`
    );
  }
  if (err instanceof AppwriteException) {
    if (err.code === 401) return new Error(context ? `${context}: Unauthorized (check session or table permissions).` : 'Invalid email or password.');
    if (err.code === 404) return new Error(context ? `${context}: Table or database not found (${err.message}).` : err.message);
    if (err.code === 400) return new Error(context ? `${context}: Check table columns match the schema (${err.message}).` : err.message);
    return new Error(err.message || `Appwrite error (${err.code}).`);
  }
  return err instanceof Error ? err : new Error('Request failed.');
}

function isNotFoundError(err: unknown): boolean {
  return err instanceof AppwriteException && err.code === 404;
}

export async function testAppwriteConnection(config: AppwriteConfig): Promise<{ ok: boolean; message: string }> {
  const endpoint = config.endpoint.trim().replace(/\/$/, '');
  const projectId = config.projectId.trim();
  if (!endpoint || !projectId) {
    return { ok: false, message: 'Endpoint and Project ID are required.' };
  }
  try {
    const client = new Client().setEndpoint(endpoint).setProject(projectId);
    const account = new Account(client);
    await account.get();
    return { ok: true, message: 'Connected to Appwrite and active session verified.' };
  } catch (err) {
    if (isOriginOrFetchError(err)) {
      const host = currentHostname();
      return {
        ok: false,
        message: `Origin blocked by Appwrite (CORS). Add hostname "${host}" as a Web platform in Appwrite Console → Overview → Platforms.`,
      };
    }
    if (err instanceof AppwriteException) {
      if (err.code === 401) {
        return { ok: true, message: 'Appwrite project reachable. Ready to sign in or create an account.' };
      }
      if (err.code === 404) {
        return { ok: false, message: 'Project ID not found on that endpoint.' };
      }
      return { ok: false, message: err.message || `Appwrite returned status ${err.code}.` };
    }
    return {
      ok: false,
      message: `Network or CORS error. Add "${currentHostname()}" as a Web platform in your Appwrite console.`,
    };
  }
}

export function createAppwriteAdapter(config: AppwriteConfig): ChatAdapter {
  const client = new Client().setEndpoint(config.endpoint).setProject(config.projectId);
  const account = new Account(client);
  const tablesDB = new TablesDB(client);
  const databases = new Databases(client);
  const storage = new Storage(client);

  let currentUser: ChatUser | null = null;
  let activeCallbacks: RealtimeCallbacks | null = null;
  let rtSocket: WebSocket | null = null;
  let rtHeartbeatTimer: ReturnType<typeof setInterval> | null = null;
  let rtRetryTimer: ReturnType<typeof setTimeout> | null = null;
  let rtSubSeq = 0;
  let realtimeStarted = false;
  let realtimeErrorCount = 0;
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let followSyncChain: Promise<unknown> = Promise.resolve();
  let isDisposed = false;
  let useTablesApi = true;
  let hasConversationsTable = Boolean(config.conversationsCollectionId.trim());

  const profilesCache = new Map<string, ChatUser>();
  const conversationsCache = new Map<string, ChatConversation>();
  const messagesCache = new Map<string, ChatMessage>();
  const localPrefsKey = `relay_aw_prefs_${config.projectId}`;

  function stopPolling() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  async function syncSnapshotOnce() {
    if (isDisposed || !currentUser || !activeCallbacks) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    const cbs = activeCallbacks;
    try {
      const profileRows = await listRows(config.profilesCollectionId, [Query.limit(100)]);
      for (const row of profileRows) {
        const p = mapProfile(row);
        profilesCache.set(p.id, p);
        cbs.onProfileUpsert(p);
      }
    } catch {
      // Best-effort polling sync
    }

    if (hasConversationsTable && config.conversationsCollectionId.trim()) {
      try {
        let convRows: AnyRecord[] = [];
        try {
          convRows = await listRows(config.conversationsCollectionId, [
            Query.contains('participantIds', [currentUser.id]),
            Query.limit(100),
          ]);
        } catch {
          const allConvs = await listRows(config.conversationsCollectionId, [Query.limit(100)]);
          convRows = allConvs.filter((r) => parseStringArray(r.participantIds).includes(currentUser!.id));
        }
        for (const row of convRows) {
          const c = mapConversation(row);
          conversationsCache.set(c.id, c);
          cbs.onConversationUpsert(c);
          try {
            const msgRows = await listRows(config.messagesCollectionId, [
              Query.equal('conversationId', c.id),
              Query.limit(100),
            ]);
            for (const mRow of msgRows) {
              const m = mapMessage(mRow);
              const had = messagesCache.has(m.id);
              messagesCache.set(m.id, m);
              if (!had) cbs.onMessageCreate(m);
              else cbs.onMessageUpdate(m);
            }
          } catch {
            // Skip failed conversation slice
          }
        }
      } catch {
        // Best-effort polling sync
      }
    }
    await pollRecentCallSignals();
    cbs.onConnectionChange(true);
  }

  const seenRelaySignals = new Set<string>();
  const callChunkBuffers = new Map<
    string,
    { total: number; parts: Map<number, string>; createdAt: number; callId: string }
  >();
  let callBurstTimer: ReturnType<typeof setInterval> | null = null;
  let callBurstUntil = 0;

  function stopCallSignalPollingBurst() {
    if (callBurstTimer) {
      clearInterval(callBurstTimer);
      callBurstTimer = null;
    }
    callBurstUntil = 0;
  }

  function startCallSignalPollingBurst(durationMs = 28_000) {
    if (isDisposed || !currentUser || !activeCallbacks) return;
    callBurstUntil = Math.max(callBurstUntil, Date.now() + durationMs);
    if (callBurstTimer) return;
    callBurstTimer = setInterval(() => {
      if (isDisposed || !currentUser || !activeCallbacks || Date.now() > callBurstUntil) {
        stopCallSignalPollingBurst();
        return;
      }
      pollRecentCallSignals().catch(() => {});
    }, 1200);
  }

  function reassembleCallEnvelope(env: any): any | null {
    if (!env || typeof env.type !== 'string') return null;
    if (env.type !== 'call:chunk') return env;
    const p = env.payload || {};
    const parentId = String(p.parentId || '');
    const total = Number(p.total || 0);
    const idx = Number(p.idx ?? -1);
    const data = typeof p.data === 'string' ? p.data : '';
    if (!parentId || !Number.isInteger(total) || total <= 0 || total > 64 || !Number.isInteger(idx) || idx < 0 || idx >= total) {
      return null;
    }
    const now = Date.now();
    for (const [k, buf] of callChunkBuffers.entries()) {
      if (now - buf.createdAt > CALL_SIGNAL_TTL_MS) {
        callChunkBuffers.delete(k);
      }
    }
    let entry = callChunkBuffers.get(parentId);
    if (!entry) {
      entry = { total, parts: new Map(), createdAt: now, callId: String(p.callId || '') };
      callChunkBuffers.set(parentId, entry);
    }
    entry.parts.set(idx, data);
    if (entry.parts.size < entry.total) return null;
    let joined = '';
    for (let i = 0; i < entry.total; i++) {
      const part = entry.parts.get(i);
      if (part === undefined) return null;
      joined += part;
    }
    callChunkBuffers.delete(parentId);
    return safeParseJson<any>(joined, null);
  }

  async function pollRecentCallSignals() {
    if (isDisposed || !currentUser || !activeCallbacks) return;
    const meId = currentUser.id;
    try {
      const rows = await listRows(config.messagesCollectionId, [
        Query.equal('conversationId', CALL_SIGNAL_CONV_ID),
        Query.orderDesc('$createdAt'),
        Query.limit(100),
      ]);
      if (isDisposed || !activeCallbacks) return;
      const now = Date.now();
      const orderedRows = [...rows].reverse();
      const parsedEnvs: Array<{ row: AnyRecord; env: any; createdMs: number }> = [];
      for (const row of orderedRows) {
        if (row.deleted) continue;
        const rawEnv = safeParseJson<any>(row.attachmentJson || row.text, null);
        if (!rawEnv || typeof rawEnv.type !== 'string') continue;
        const createdMs = new Date(String(rawEnv.createdAt || row.createdAt || row.$createdAt || '')).getTime();
        if (!Number.isFinite(createdMs) || now - createdMs > CALL_SIGNAL_TTL_MS) continue;
        if (rawEnv.type === 'call:chunk') {
          if (rawEnv.fromUserId === meId) continue;
          const targetedToMe =
            (typeof rawEnv.toUserId === 'string' && rawEnv.toUserId === meId) ||
            (Array.isArray(rawEnv.targetUserIds) && rawEnv.targetUserIds.map(String).includes(meId));
          if (!targetedToMe) continue;
          const assembled = reassembleCallEnvelope(rawEnv);
          if (assembled && typeof assembled.type === 'string') {
            parsedEnvs.push({ row, env: assembled, createdMs });
          }
        } else {
          parsedEnvs.push({ row, env: rawEnv, createdMs });
        }
      }

      const endedCallIds = new Set<string>();
      const handledInviteCallIds = new Set<string>();
      for (const { env } of parsedEnvs) {
        const callId = String(env.payload?.callId || '');
        if (!callId) continue;
        if (
          env.type === 'call:ended' ||
          env.type === 'call:hangup' ||
          (env.type === 'call:reject' && env.fromUserId === meId)
        ) {
          endedCallIds.add(callId);
          handledInviteCallIds.add(callId);
        } else if (env.type === 'call:accept' && env.fromUserId === meId) {
          handledInviteCallIds.add(callId);
        }
      }
      const invites: Array<{ row: AnyRecord; env: any }> = [];
      for (const { row, env } of parsedEnvs) {
        const callId = String(env.payload?.callId || '');
        const sigId = String(env.signalId || row.$id);
        if (env.fromUserId === meId) continue;
        const targetedToMe =
          (typeof env.toUserId === 'string' && env.toUserId === meId) ||
          (Array.isArray(env.targetUserIds) && env.targetUserIds.map(String).includes(meId));
        if (!targetedToMe) continue;

        if (env.type === 'call:invite') {
          invites.push({ row, env });
        } else if (!seenRelaySignals.has(sigId)) {
          if (
            callId &&
            endedCallIds.has(callId) &&
            env.type !== 'call:ended' &&
            env.type !== 'call:hangup'
          ) {
            continue;
          }
          seenRelaySignals.add(sigId);
          if (env.type === 'call:ended' || env.type === 'call:hangup') {
            stopCallSignalPollingBurst();
          } else if (
            env.type === 'call:accept' ||
            env.type === 'call:offer' ||
            env.type === 'call:answer' ||
            env.type === 'call:ice-batch'
          ) {
            startCallSignalPollingBurst();
          }
          activeCallbacks?.onCallSignal?.({
            signalId: sigId,
            type: String(env.type),
            fromUserId: String(env.fromUserId || row.senderId || ''),
            targetUserIds: Array.isArray(env.targetUserIds) ? env.targetUserIds.map(String) : undefined,
            toUserId: typeof env.toUserId === 'string' ? env.toUserId : undefined,
            payload: env.payload && typeof env.payload === 'object' ? env.payload : {},
            createdAt: String(env.createdAt || row.createdAt || row.$createdAt || ''),
          });
        }
      }
      for (const item of invites) {
        const { env, row } = item;
        const callId = String(env.payload?.callId || '');
        const sigId = String(env.signalId || row.$id);
        if (callId && handledInviteCallIds.has(callId)) continue;
        if (seenRelaySignals.has(sigId)) continue;
        seenRelaySignals.add(sigId);
        startCallSignalPollingBurst();
        activeCallbacks?.onCallSignal?.({
          signalId: sigId,
          type: 'call:invite',
          fromUserId: String(env.fromUserId || row.senderId || ''),
          targetUserIds: Array.isArray(env.targetUserIds) ? env.targetUserIds.map(String) : undefined,
          payload: { ...(env.payload || {}), replayed: true },
          createdAt: String(env.createdAt || row.createdAt || row.$createdAt || ''),
        });
      }
      if (seenRelaySignals.size > 400) {
        const keep = Array.from(seenRelaySignals).slice(-200);
        seenRelaySignals.clear();
        for (const id of keep) seenRelaySignals.add(id);
      }
    } catch {
      // Best-effort call signal check
    }
  }

  function startPollingFallback() {
    if (pollTimer || isDisposed || !currentUser) return;
    pollTimer = setInterval(() => {
      syncSnapshotOnce().catch(() => {});
    }, 6000);
  }

  function clearRealtimeTimers() {
    if (rtHeartbeatTimer) {
      clearInterval(rtHeartbeatTimer);
      rtHeartbeatTimer = null;
    }
    if (rtRetryTimer) {
      clearTimeout(rtRetryTimer);
      rtRetryTimer = null;
    }
  }

  function closeRealtimeSocket() {
    if (rtHeartbeatTimer) {
      clearInterval(rtHeartbeatTimer);
      rtHeartbeatTimer = null;
    }
    if (rtSocket) {
      const ws = rtSocket;
      rtSocket = null;
      // Detach handlers first so closing a CONNECTING socket never emits a phantom error
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      try {
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close(1000);
        }
      } catch {
        // Ignore close errors
      }
    }
  }

  function stopRealtime() {
    stopPolling();
    stopCallSignalPollingBurst();
    clearRealtimeTimers();
    realtimeStarted = false;
    realtimeErrorCount = 0;
    closeRealtimeSocket();
  }

  function handleRealtimeEvent(event: { events?: string[]; payload?: AnyRecord }) {
    if (isDisposed || !activeCallbacks || !event.payload) return;
    const cbs = activeCallbacks;
    const evList = event.events || [];
    const doc = event.payload;

    const isProfileEvent = evList.some(
      (e) =>
        e.includes(`.tables.${config.profilesCollectionId}.`) ||
        e.includes(`.collections.${config.profilesCollectionId}.`)
    );
    if (isProfileEvent) {
      const p = mapProfile(doc);
      profilesCache.set(p.id, p);
      cbs.onProfileUpsert(p);
      return;
    }

    if (config.conversationsCollectionId.trim()) {
      const isConvEvent = evList.some(
        (e) =>
          e.includes(`.tables.${config.conversationsCollectionId}.`) ||
          e.includes(`.collections.${config.conversationsCollectionId}.`)
      );
      if (isConvEvent) {
        const c = mapConversation(doc);
        if (currentUser && c.participantIds.includes(currentUser.id)) {
          conversationsCache.set(c.id, c);
          cbs.onConversationUpsert(c);
          const typingMap = safeParseJson<Record<string, { name: string; at: number }>>(doc.typingJson, {});
          const now = Date.now();
          for (const [uid, info] of Object.entries(typingMap)) {
            if (uid !== currentUser.id) {
              cbs.onTypingUpdate(c.id, uid, info.name, now - info.at < 5000);
            }
          }
        }
        return;
      }
    }

    const isMsgEvent = evList.some(
      (e) =>
        e.includes(`.tables.${config.messagesCollectionId}.`) ||
        e.includes(`.collections.${config.messagesCollectionId}.`)
    );
    if (isMsgEvent) {
      const isDeleteEvent = evList.some((e) => e.endsWith('.delete'));
      if (doc.conversationId === PROFILE_POSTS_CONV_ID) {
        if (isDeleteEvent || doc.deleted) {
          cbs.onProfilePostDelete?.(doc.$id);
        } else {
          cbs.onProfilePostUpsert?.(mapProfilePost(doc));
        }
        return;
      }
      if (doc.conversationId === STATUSES_CONV_ID) {
        if (isDeleteEvent || doc.deleted) {
          cbs.onStatusDelete?.(doc.$id);
        } else {
          const mappedStatus = mapUserStatus(doc);
          if (new Date(mappedStatus.expiresAt).getTime() > Date.now()) {
            cbs.onStatusUpsert?.(mappedStatus);
          } else {
            cbs.onStatusDelete?.(doc.$id);
          }
        }
        return;
      }
      if (doc.conversationId === CALL_SIGNAL_CONV_ID) {
        if (!isDeleteEvent && !doc.deleted && currentUser) {
          const rawEnv = safeParseJson<any>(doc.attachmentJson || doc.text, null);
          if (rawEnv && typeof rawEnv.type === 'string' && typeof rawEnv.signalId === 'string') {
            if (rawEnv.fromUserId === currentUser.id) return;
            const targetedToMe =
              (typeof rawEnv.toUserId === 'string' && rawEnv.toUserId === currentUser.id) ||
              (Array.isArray(rawEnv.targetUserIds) && rawEnv.targetUserIds.map(String).includes(currentUser.id));
            if (!targetedToMe) return;
            const env = reassembleCallEnvelope(rawEnv);
            if (!env || typeof env.type !== 'string' || typeof env.signalId !== 'string') return;
            if (env.type === 'call:ended' || env.type === 'call:hangup') {
              stopCallSignalPollingBurst();
            } else {
              startCallSignalPollingBurst();
            }
            seenRelaySignals.add(String(env.signalId));
            cbs.onCallSignal?.({
              signalId: String(env.signalId),
              type: String(env.type),
              fromUserId: String(env.fromUserId || doc.senderId || ''),
              targetUserIds: Array.isArray(env.targetUserIds) ? env.targetUserIds.map(String) : undefined,
              toUserId: typeof env.toUserId === 'string' ? env.toUserId : undefined,
              payload: env.payload && typeof env.payload === 'object' ? env.payload : {},
              createdAt: String(env.createdAt || doc.createdAt || doc.$createdAt || ''),
            });
          }
        }
        return;
      }

      const m = mapMessage(doc);
      if (isDeleteEvent) {
        messagesCache.delete(m.id);
        const conv = conversationsCache.get(m.conversationId);
        if (conv) cbs.onConversationCleared(conv.id, conv);
        return;
      }

      const alreadyHad = messagesCache.has(m.id);
      messagesCache.set(m.id, m);

      if (!hasConversationsTable && currentUser) {
        const pair = parseDirectParticipantsFromConvId(m.conversationId);
        const involvesMe =
          m.senderId === currentUser.id ||
          (pair !== null && (pair[0] === currentUser.id || pair[1] === currentUser.id)) ||
          m.conversationId.includes(currentUser.id);
        if (!involvesMe) return;

        const convMessages = Array.from(messagesCache.values()).filter(
          (item) => item.conversationId === m.conversationId
        );
        const derived = buildDerivedConversation(m.conversationId, convMessages, currentUser.id);
        conversationsCache.set(derived.id, derived);
        cbs.onConversationUpsert(derived);
      }

      if (!alreadyHad) cbs.onMessageCreate(m);
      else cbs.onMessageUpdate(m);
    }
  }

  function getRealtimeChannels(): string[] {
    const channels: string[] = useTablesApi
      ? [
          String(Channel.tablesdb(config.databaseId).table(config.profilesCollectionId).row()),
          String(Channel.tablesdb(config.databaseId).table(config.messagesCollectionId).row()),
        ]
      : [
          `databases.${config.databaseId}.collections.${config.profilesCollectionId}.documents`,
          `databases.${config.databaseId}.collections.${config.messagesCollectionId}.documents`,
        ];

    if (config.conversationsCollectionId.trim()) {
      channels.push(
        useTablesApi
          ? String(Channel.tablesdb(config.databaseId).table(config.conversationsCollectionId).row())
          : `databases.${config.databaseId}.collections.${config.conversationsCollectionId}.documents`
      );
    }
    return channels;
  }

  function getRealtimeUrl(): string {
    const base = config.endpoint
      .trim()
      .replace(/\/+$/, '')
      .replace(/^https:\/\//i, 'wss://')
      .replace(/^http:\/\//i, 'ws://');
    const channelParams = getRealtimeChannels()
      .map((ch) => `channels[]=${encodeURIComponent(ch)}`)
      .join('&');
    return `${base}/realtime?project=${encodeURIComponent(config.projectId.trim())}${channelParams ? `&${channelParams}` : ''}`;
  }

  function handleRealtimeFailure() {
    if (isDisposed || !currentUser || !activeCallbacks) return;
    closeRealtimeSocket();
    realtimeStarted = false;
    realtimeErrorCount += 1;
    // Always keep REST polling running seamlessly when WebSocket is unavailable
    startPollingFallback();
    if (realtimeErrorCount <= 1 && !rtRetryTimer) {
      rtRetryTimer = setTimeout(() => {
        rtRetryTimer = null;
        if (!isDisposed && currentUser && activeCallbacks && !realtimeStarted) {
          ensureRealtimeStarted();
        }
      }, 5000);
    }
  }

  function ensureRealtimeStarted() {
    if (isDisposed || !currentUser || !activeCallbacks || realtimeStarted) return;
    if (typeof WebSocket === 'undefined') {
      startPollingFallback();
      return;
    }

    realtimeStarted = true;
    closeRealtimeSocket();

    let ws: WebSocket;
    try {
      ws = new WebSocket(getRealtimeUrl());
    } catch {
      handleRealtimeFailure();
      return;
    }
    rtSocket = ws;
    const channels = getRealtimeChannels();

    ws.onopen = () => {
      if (isDisposed || ws !== rtSocket) return;
      pollRecentCallSignals().catch(() => {});
      if (rtHeartbeatTimer) clearInterval(rtHeartbeatTimer);
      rtHeartbeatTimer = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          try {
            ws.send(JSON.stringify({ type: 'ping' }));
          } catch {
            // Ignore transient send error
          }
        }
      }, 20000);
    };

    ws.onmessage = (ev) => {
      if (isDisposed || ws !== rtSocket || typeof ev.data !== 'string') return;
      let packet: { type?: string; data?: any };
      try {
        packet = JSON.parse(ev.data);
      } catch {
        return;
      }

      if (packet.type === 'connected') {
        realtimeErrorCount = 0;
        stopPolling();
        rtSubSeq += 1;
        try {
          ws.send(
            JSON.stringify({
              type: 'subscribe',
              data: [
                {
                  subscriptionId: `relay-sub-${rtSubSeq}`,
                  channels,
                  queries: [],
                },
              ],
            })
          );
        } catch {
          handleRealtimeFailure();
          return;
        }
        activeCallbacks?.onConnectionChange(true);
        return;
      }

      if (packet.type === 'event' && packet.data) {
        handleRealtimeEvent(packet.data);
      }
    };

    ws.onerror = () => {
      if (isDisposed || ws !== rtSocket) return;
      handleRealtimeFailure();
    };

    ws.onclose = (ev) => {
      if (isDisposed || ws !== rtSocket) return;
      if (ev.code === 1000) {
        rtSocket = null;
        realtimeStarted = false;
        if (!pollTimer) activeCallbacks?.onConnectionChange(false);
        return;
      }
      handleRealtimeFailure();
    };
  }

  function loadLocalPrefs(): Record<string, { pinned?: boolean; muted?: boolean; archived?: boolean }> {
    try {
      return JSON.parse(localStorage.getItem(localPrefsKey) || '{}');
    } catch {
      return {};
    }
  }

  function saveLocalPref(convId: string, key: 'pinned' | 'muted' | 'archived', val: boolean) {
    const all = loadLocalPrefs();
    all[convId] = { ...(all[convId] || {}), [key]: val };
    try {
      localStorage.setItem(localPrefsKey, JSON.stringify(all));
    } catch {
      // Ignore
    }
  }

  // Unified CRUD helper supporting Appwrite Cloud 2.x TablesDB AND legacy Databases collections
  async function listRows(tableId: string, queries: string[] = []): Promise<AnyRecord[]> {
    if (useTablesApi) {
      try {
        const res = await tablesDB.listRows<AnyRecord>(config.databaseId, tableId, queries);
        return res.rows;
      } catch (err) {
        if (err instanceof AppwriteException && err.code === 404 && /route|endpoint/i.test(err.message)) {
          useTablesApi = false;
        } else {
          throw err;
        }
      }
    }
    const res = await databases.listDocuments<Models.Document & Record<string, any>>(
      config.databaseId,
      tableId,
      queries
    );
    return res.documents as unknown as AnyRecord[];
  }

  async function getRow(tableId: string, rowId: string): Promise<AnyRecord> {
    if (useTablesApi) {
      try {
        return await tablesDB.getRow<AnyRecord>(config.databaseId, tableId, rowId);
      } catch (err) {
        if (err instanceof AppwriteException && err.code === 404 && /route|endpoint/i.test(err.message)) {
          useTablesApi = false;
        } else {
          throw err;
        }
      }
    }
    return (await databases.getDocument(config.databaseId, tableId, rowId)) as unknown as AnyRecord;
  }

  async function createRow(tableId: string, rowId: string, data: Record<string, any>): Promise<AnyRecord> {
    if (useTablesApi) {
      try {
        return await tablesDB.createRow<AnyRecord>(config.databaseId, tableId, rowId, data);
      } catch (err) {
        if (err instanceof AppwriteException && err.code === 404 && /route|endpoint/i.test(err.message)) {
          useTablesApi = false;
        } else {
          throw err;
        }
      }
    }
    return (await databases.createDocument(config.databaseId, tableId, rowId, data)) as unknown as AnyRecord;
  }

  async function updateRow(tableId: string, rowId: string, data: Record<string, any>): Promise<AnyRecord> {
    if (useTablesApi) {
      try {
        return await tablesDB.updateRow<AnyRecord>(config.databaseId, tableId, rowId, data);
      } catch (err) {
        if (err instanceof AppwriteException && err.code === 404 && /route|endpoint/i.test(err.message)) {
          useTablesApi = false;
        } else {
          throw err;
        }
      }
    }
    return (await databases.updateDocument(config.databaseId, tableId, rowId, data)) as unknown as AnyRecord;
  }

  async function deleteRow(tableId: string, rowId: string): Promise<void> {
    if (useTablesApi) {
      try {
        await tablesDB.deleteRow(config.databaseId, tableId, rowId);
        return;
      } catch (err) {
        if (err instanceof AppwriteException && err.code === 404 && /route|endpoint/i.test(err.message)) {
          useTablesApi = false;
        } else {
          throw err;
        }
      }
    }
    await databases.deleteDocument(config.databaseId, tableId, rowId);
  }

  // Remember columns that Appwrite reports as single String (not Array) so we can serialize them cleanly
  const singleStringCols = new Map<string, Set<string>>();

  function adaptDataForTable(tableId: string, data: Record<string, any>): Record<string, any> {
    const knownSingle = singleStringCols.get(tableId);
    if (!knownSingle || knownSingle.size === 0) return data;
    const next: Record<string, any> = { ...data };
    for (const col of knownSingle) {
      if (Array.isArray(next[col])) {
        next[col] = next[col].join(',');
      }
    }
    return next;
  }

  async function writeRowResilient(
    mode: 'create' | 'update',
    tableId: string,
    rowId: string,
    rawData: Record<string, any>
  ): Promise<AnyRecord> {
    let payload = adaptDataForTable(tableId, rawData);
    for (let attempt = 0; attempt < 8; attempt++) {
      try {
        return mode === 'create'
          ? await createRow(tableId, rowId, payload)
          : await updateRow(tableId, rowId, payload);
      } catch (err) {
        const attr = extractStringTypeMismatchAttr(err);
        if (attr && Array.isArray(payload[attr])) {
          const csv = payload[attr].join(',');
          if (csv.length > 64) {
            throw new Error(
              `Column "${attr}" in Appwrite is a single 64-char String instead of an Array, so it can't hold all members. Delete and recreate "${attr}" with Array = ON.`
            );
          }
          let set = singleStringCols.get(tableId);
          if (!set) {
            set = new Set();
            singleStringCols.set(tableId, set);
          }
          set.add(attr);
          payload = { ...payload, [attr]: csv };
          continue;
        }
        throw err;
      }
    }
    throw new Error('Could not save row due to mismatched column types in Appwrite.');
  }

  function buildDerivedConversation(convId: string, convMessages: ChatMessage[], meId: string): ChatConversation {
    const sorted = [...convMessages].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const chatOnly = sorted.filter((m) => !m.attachment?.snap?.isSnap);
    const last = chatOnly[chatOnly.length - 1];
    const parsedPair = parseDirectParticipantsFromConvId(convId);
    const participantSet = new Set<string>(parsedPair || [meId]);
    for (const m of sorted) {
      if (m.senderId) participantSet.add(m.senderId);
    }
    const prefs = loadLocalPrefs()[convId] || {};
    return {
      id: convId,
      type: 'direct',
      title: '',
      description: '',
      avatarUrl: '',
      participantIds: Array.from(participantSet),
      directKey: convId,
      createdBy: meId,
      lastMessageText: last ? previewText(last) : '',
      lastMessageSenderId: last?.senderId || '',
      lastMessageAt: last?.createdAt || new Date().toISOString(),
      lastMessageStatus: last && last.readBy.length > 1 ? 'read' : 'sent',
      pinnedBy: prefs.pinned ? [meId] : [],
      mutedBy: prefs.muted ? [meId] : [],
      archivedBy: prefs.archived ? [meId] : [],
      createdAt: sorted[0]?.createdAt || new Date().toISOString(),
    };
  }

  async function ensureProfileRow(user: Models.User<Models.Preferences>): Promise<ChatUser> {
    const now = new Date().toISOString();
    const fallbackName = user.phone || (user.email ? user.email.split('@')[0] : 'User');
    const displayName = user.name || fallbackName;

    let rows: AnyRecord[] = [];
    try {
      rows = await listRows(config.profilesCollectionId, [Query.equal('userId', user.$id), Query.limit(1)]);
    } catch {
      try {
        const direct = await getRow(config.profilesCollectionId, user.$id);
        rows = [direct];
      } catch {
        rows = [];
      }
    }

    if (rows.length > 0) {
      const existing = rows[0];
      try {
        const patch: Record<string, any> = {
          name: displayName,
          isOnline: true,
          lastSeen: now,
        };
        if (user.email) patch.email = user.email;
        if (user.phone) patch.phone = user.phone;
        const updated = await updateRow(config.profilesCollectionId, existing.$id, patch);
        return mapProfile(updated);
      } catch {
        return mapProfile(existing);
      }
    }

    // Create profile row (use user.$id as row ID for clean lookup)
    try {
      const payload: Record<string, any> = {
        userId: user.$id,
        name: displayName,
        email: user.email || '',
        about: 'Available on Gvone',
        avatarUrl: '',
        isOnline: true,
        lastSeen: now,
      };
      if (user.phone) payload.phone = user.phone;
      const created = await createRow(config.profilesCollectionId, user.$id, payload);
      return mapProfile(created);
    } catch {
      // Retry without optional phone column in case user's table doesn't have a phone column yet
      try {
        const created = await createRow(config.profilesCollectionId, user.$id, {
          userId: user.$id,
          name: displayName,
          email: user.email || user.phone || '',
          about: 'Available on Gvone',
          avatarUrl: '',
          isOnline: true,
          lastSeen: now,
        });
        return mapProfile(created);
      } catch {
        return {
          id: user.$id,
          name: displayName,
          email: user.email || '',
          phone: user.phone || '',
          about: 'Available on Gvone',
          avatarUrl: '',
          isOnline: true,
          lastSeen: now,
          profileDocId: user.$id,
        };
      }
    }
  }

  async function bootstrap(): Promise<AuthBootstrapResult> {
    const user = await account.get();
    const myProfile = await ensureProfileRow(user);
    currentUser = myProfile;

    profilesCache.clear();
    let profiles: ChatUser[] = [myProfile];
    try {
      const profileRows = await listRows(config.profilesCollectionId, [Query.limit(100)]);
      profiles = profileRows.map(mapProfile);
      if (!profiles.some((p) => p.id === myProfile.id)) profiles.push(myProfile);
    } catch (err) {
      console.warn('Could not list profile rows:', err);
    }
    for (const p of profiles) profilesCache.set(p.id, p);

    conversationsCache.clear();
    messagesCache.clear();
    let conversations: ChatConversation[] = [];
    const messages: ChatMessage[] = [];

    if (hasConversationsTable && config.conversationsCollectionId.trim()) {
      try {
        let convRows: AnyRecord[] = [];
        try {
          convRows = await listRows(config.conversationsCollectionId, [
            Query.contains('participantIds', [user.$id]),
            Query.limit(100),
          ]);
        } catch {
          // Fallback if participantIds is a single CSV string or missing index
          const allConvs = await listRows(config.conversationsCollectionId, [Query.limit(100)]);
          convRows = allConvs.filter((r) => parseStringArray(r.participantIds).includes(user.$id));
        }
        conversations = convRows
          .map(mapConversation)
          .sort((a, b) => (b.lastMessageAt || b.createdAt).localeCompare(a.lastMessageAt || a.createdAt));
        for (const c of conversations) conversationsCache.set(c.id, c);

        for (const conv of conversations) {
          try {
            const msgRows = await listRows(config.messagesCollectionId, [
              Query.equal('conversationId', conv.id),
              Query.limit(100),
            ]);
            for (const row of msgRows) {
              const mapped = mapMessage(row);
              messagesCache.set(mapped.id, mapped);
              messages.push(mapped);
            }
          } catch (err) {
            console.warn('Could not list messages for conversation:', conv.id, err);
          }
        }
      } catch (err) {
        if (isNotFoundError(err)) {
          hasConversationsTable = false;
        } else {
          throw friendlyAppwriteError(err, 'Loading conversations');
        }
      }
    }

    // Derived conversation mode using only the `profile` + `message` tables!
    if (!hasConversationsTable) {
      try {
        const allMsgRows = await listRows(config.messagesCollectionId, [Query.limit(200)]);
        const byConv = new Map<string, ChatMessage[]>();
        for (const row of allMsgRows) {
          if (
            row.conversationId === PROFILE_POSTS_CONV_ID ||
            row.conversationId === STATUSES_CONV_ID ||
            row.conversationId === CALL_SIGNAL_CONV_ID
          ) {
            continue;
          }
          const mapped = mapMessage(row);
          const pair = parseDirectParticipantsFromConvId(mapped.conversationId);
          const involvesMe =
            mapped.senderId === user.$id ||
            (pair !== null && (pair[0] === user.$id || pair[1] === user.$id)) ||
            mapped.conversationId.includes(user.$id);
          if (!involvesMe) continue;
          messagesCache.set(mapped.id, mapped);
          messages.push(mapped);
          const bucket = byConv.get(mapped.conversationId) || [];
          bucket.push(mapped);
          byConv.set(mapped.conversationId, bucket);
        }

        conversations = Array.from(byConv.entries())
          .map(([cid, list]) => buildDerivedConversation(cid, list, user.$id))
          .sort((a, b) => (b.lastMessageAt || b.createdAt).localeCompare(a.lastMessageAt || a.createdAt));

        for (const c of conversations) conversationsCache.set(c.id, c);
      } catch (err) {
        console.warn('Could not load message rows:', err);
      }
    }

    messages.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    ensureRealtimeStarted();
    return { user: myProfile, profiles, conversations, messages };
  }

  return {
    mode: 'appwrite',

    async restoreSession() {
      try {
        await account.get();
        return await bootstrap();
      } catch (err) {
        if (err instanceof AppwriteException && err.code === 401) {
          return null;
        }
        throw err;
      }
    },

    async requestPhoneOtp(phone) {
      const cleanPhone = phone.replace(/[^\d+]/g, '');
      if (!/^\+[1-9]\d{6,14}$/.test(cleanPhone)) {
        throw new Error('Enter a valid mobile number with country code (e.g. +919876543210).');
      }
      try {
        const token = await account.createPhoneToken({
          userId: ID.unique(),
          phone: cleanPhone,
        });
        return { tokenId: token.userId || token.$id };
      } catch (err) {
        if (err instanceof AppwriteException && (err.code === 400 || err.code === 501 || err.code === 503)) {
          throw new Error(
            `${err.message || 'Could not send SMS code.'} Make sure Phone auth and an SMS provider (Twilio, Msg91, Telesign, or Vonage) are enabled in your Appwrite console.`
          );
        }
        throw friendlyAppwriteError(err, 'Sending OTP');
      }
    },

    async verifyPhoneOtp(tokenId, secret, name) {
      const cleanSecret = secret.replace(/\s+/g, '');
      if (!cleanSecret || cleanSecret.length < 4) {
        throw new Error('Enter the verification code sent to your mobile number.');
      }
      try {
        await account.createSession({ tokenId, secret: cleanSecret });
        const cleanName = name?.trim();
        if (cleanName) {
          await account.updateName(cleanName);
        }
      } catch (err) {
        if (err instanceof AppwriteException && err.code === 401) {
          throw new Error('Invalid or expired verification code. Please try again.');
        }
        throw friendlyAppwriteError(err, 'Verifying OTP');
      }
      return bootstrap();
    },

    async signInWithPhone() {
      throw new Error('Use SMS OTP verification when connected to Appwrite.');
    },

    async signIn(email, password) {
      try {
        await account.createEmailPasswordSession(email.trim(), password);
      } catch (err) {
        throw friendlyAppwriteError(err);
      }
      return bootstrap();
    },

    async signUp(name, email, password) {
      const cleanName = name.trim();
      const cleanEmail = email.trim();
      if (!cleanName) throw new Error('Display name is required.');
      if (password.length < 8) throw new Error('Password must be at least 8 characters.');
      try {
        await account.create(ID.unique(), cleanEmail, password, cleanName);
        await account.createEmailPasswordSession(cleanEmail, password);
      } catch (err) {
        throw friendlyAppwriteError(err);
      }
      return bootstrap();
    },

    async signOut() {
      if (currentUser?.profileDocId) {
        try {
          await updateRow(config.profilesCollectionId, currentUser.profileDocId, {
            isOnline: false,
            lastSeen: new Date().toISOString(),
          });
        } catch {
          // Best-effort
        }
      }
      try {
        await account.deleteSession('current');
      } catch {
        // Ignore
      }
      stopRealtime();
      currentUser = null;
    },

    async updateProfile(name, about) {
      if (!currentUser) throw new Error('Not signed in.');
      const cleanName = name.trim() || currentUser.name;
      const cleanAbout = about.trim() || 'Available on Gvone';
      await account.updateName(cleanName);
      const docId = currentUser.profileDocId || currentUser.id;
      try {
        const updated = await updateRow(config.profilesCollectionId, docId, {
          name: cleanName,
          about: cleanAbout,
          lastSeen: new Date().toISOString(),
        });
        const mapped = mapProfile(updated);
        currentUser = mapped;
        profilesCache.set(mapped.id, mapped);
        return mapped;
      } catch {
        const localUpdated = { ...currentUser, name: cleanName, about: cleanAbout };
        currentUser = localUpdated;
        profilesCache.set(localUpdated.id, localUpdated);
        return localUpdated;
      }
    },

    async ensureDirectConversation(targetUserId) {
      if (!currentUser) throw new Error('Not signed in.');
      const pair = [currentUser.id, targetUserId].sort();
      const directKey = makeDirectKey(pair[0], pair[1]);

      for (const existing of conversationsCache.values()) {
        if (existing.type === 'direct' && (existing.directKey === directKey || existing.id === directKey)) {
          return existing;
        }
      }

      if (!hasConversationsTable || !config.conversationsCollectionId.trim()) {
        const conv = buildDerivedConversation(directKey, [], currentUser.id);
        conversationsCache.set(conv.id, conv);
        return conv;
      }

      let existingRows: AnyRecord[] = [];
      try {
        existingRows = await listRows(config.conversationsCollectionId, [
          Query.equal('directKey', directKey),
          Query.limit(1),
        ]);
      } catch {
        const allConvs = await listRows(config.conversationsCollectionId, [Query.limit(100)]);
        existingRows = allConvs.filter((r) => r.directKey === directKey);
      }
      if (existingRows.length > 0) {
        const mapped = mapConversation(existingRows[0]);
        conversationsCache.set(mapped.id, mapped);
        return mapped;
      }

      const now = new Date().toISOString();
      const created = await writeRowResilient(
        'create',
        config.conversationsCollectionId,
        makeDirectConversationId(pair[0], pair[1]),
        {
          type: 'direct',
          title: '',
          description: '',
          avatarUrl: '',
          participantIds: pair,
          directKey,
          createdBy: currentUser.id,
          lastMessageText: '',
          lastMessageSenderId: '',
          lastMessageAt: now,
          lastMessageStatus: 'sent',
          pinnedBy: [],
          mutedBy: [],
          archivedBy: [],
          typingJson: '{}',
        }
      );
      const mapped = mapConversation(created);
      conversationsCache.set(mapped.id, mapped);
      return mapped;
    },

    async createGroupConversation(title, description, participantIds) {
      if (!currentUser) throw new Error('Not signed in.');
      if (!hasConversationsTable || !config.conversationsCollectionId.trim()) {
        throw new Error('Create a conversations table in Appwrite (see Appwrite Settings -> Database Schema) to enable group chats.');
      }
      const cleanTitle = title.trim();
      if (!cleanTitle) throw new Error('Group name is required.');
      const members = Array.from(new Set([currentUser.id, ...participantIds]));
      const now = new Date().toISOString();
      const created = await writeRowResilient('create', config.conversationsCollectionId, ID.unique(), {
        type: 'group',
        title: cleanTitle,
        description: description.trim(),
        avatarUrl: '',
        participantIds: members,
        directKey: '',
        createdBy: currentUser.id,
        lastMessageText: `${currentUser.name} created group "${cleanTitle}"`,
        lastMessageSenderId: currentUser.id,
        lastMessageAt: now,
        lastMessageStatus: 'sent',
        pinnedBy: [],
        mutedBy: [],
        archivedBy: [],
        typingJson: '{}',
      });
      const mapped = mapConversation(created);
      conversationsCache.set(mapped.id, mapped);
      return mapped;
    },

    async createThreadConversation(parentConversationId, title, starterMessage) {
      if (!currentUser) throw new Error('Not signed in.');
      if (!hasConversationsTable || !config.conversationsCollectionId.trim()) {
        throw new Error('Conversations table is required in Appwrite to create threads.');
      }
      const cleanTitle = title.trim();
      if (!cleanTitle) throw new Error('Thread name is required.');
      const parent = conversationsCache.get(parentConversationId);
      const members = Array.from(
        new Set([currentUser.id, ...(parent ? parent.participantIds : [])])
      );
      const now = new Date().toISOString();
      const firstText = (starterMessage || '').trim();
      const created = await writeRowResilient('create', config.conversationsCollectionId, ID.unique(), {
        type: 'group',
        title: cleanTitle,
        description: firstText.slice(0, 260),
        avatarUrl: '',
        participantIds: members,
        directKey: `thread:${parentConversationId}`,
        createdBy: currentUser.id,
        lastMessageText: firstText || `${currentUser.name} started a thread`,
        lastMessageSenderId: currentUser.id,
        lastMessageAt: now,
        lastMessageStatus: 'sent',
        pinnedBy: [],
        mutedBy: [],
        archivedBy: [],
        typingJson: '{}',
      });
      const mapped = mapConversation(created);
      conversationsCache.set(mapped.id, mapped);
      return mapped;
    },

    async createRssConversation(title, feedUrl, participantIds) {
      if (!currentUser) throw new Error('Not signed in.');
      if (!hasConversationsTable || !config.conversationsCollectionId.trim()) {
        throw new Error('Conversations table is required in Appwrite to create RSS feed groups.');
      }
      const cleanUrl = feedUrl.trim();
      if (!/^https?:\/\/.+/i.test(cleanUrl)) {
        throw new Error('Enter a valid RSS feed URL.');
      }
      const cleanTitle = title.trim() || 'RSS Feed';
      const members = Array.from(new Set([currentUser.id, ...participantIds]));
      const now = new Date().toISOString();
      const created = await writeRowResilient('create', config.conversationsCollectionId, ID.unique(), {
        type: 'group',
        title: cleanTitle,
        description: cleanUrl,
        avatarUrl: '',
        participantIds: members,
        directKey: 'rss',
        createdBy: currentUser.id,
        lastMessageText: 'RSS Bot connected',
        lastMessageSenderId: currentUser.id,
        lastMessageAt: now,
        lastMessageStatus: 'sent',
        pinnedBy: [],
        mutedBy: [],
        archivedBy: [],
        typingJson: '{}',
      });
      const mapped = mapConversation(created);
      conversationsCache.set(mapped.id, mapped);
      return mapped;
    },

    async createBotConversation(title, configJson, participantIds) {
      if (!currentUser) throw new Error('Not signed in.');
      if (!hasConversationsTable || !config.conversationsCollectionId.trim()) {
        throw new Error('Conversations table is required in Appwrite to create AI Bot chats.');
      }
      if (/sk-[a-zA-Z0-9_-]{16,}|AIza[a-zA-Z0-9_-]{20,}/i.test(configJson)) {
        throw new Error('API keys cannot be stored in conversation metadata.');
      }
      const cleanTitle = title.trim() || 'AI Bot';
      const members = Array.from(new Set([currentUser.id, ...participantIds]));
      const now = new Date().toISOString();
      const created = await writeRowResilient('create', config.conversationsCollectionId, ID.unique(), {
        type: 'group',
        title: cleanTitle,
        description: configJson.slice(0, 2000),
        avatarUrl: '',
        participantIds: members,
        directKey: 'bot',
        createdBy: currentUser.id,
        lastMessageText: 'AI Bot connected',
        lastMessageSenderId: currentUser.id,
        lastMessageAt: now,
        lastMessageStatus: 'sent',
        pinnedBy: [],
        mutedBy: [],
        archivedBy: [],
        typingJson: '{}',
      });
      const mapped = mapConversation(created);
      conversationsCache.set(mapped.id, mapped);
      return mapped;
    },

    async getFollowedThreadIds() {
      const storageKey = `relay_followed_threads_${config.projectId}_${currentUser?.id || 'anon'}`;
      const readLocal = (): string[] => {
        try {
          const cached = JSON.parse(localStorage.getItem(storageKey) || '[]');
          return Array.isArray(cached) ? Array.from(new Set(cached.map(String).filter(Boolean))) : [];
        } catch {
          return [];
        }
      };
      try {
        const prefs = await account.getPrefs<{ followedThreadIds?: unknown }>();
        if (Array.isArray(prefs?.followedThreadIds)) {
          const list = Array.from(new Set(prefs.followedThreadIds.map(String).filter(Boolean)));
          try {
            localStorage.setItem(storageKey, JSON.stringify(list));
          } catch {
            // Ignore storage error
          }
          return list;
        }
        // Key missing in Appwrite prefs — preserve local cache instead of wiping to []
        return readLocal();
      } catch {
        return readLocal();
      }
    },

    async setThreadFollowed(threadId, followed) {
      const storageKey = `relay_followed_threads_${config.projectId}_${currentUser?.id || 'anon'}`;
      const readLocal = (): string[] => {
        try {
          const cached = JSON.parse(localStorage.getItem(storageKey) || '[]');
          return Array.isArray(cached) ? Array.from(new Set(cached.map(String).filter(Boolean))) : [];
        } catch {
          return [];
        }
      };
      // Run mutations sequentially via a shared promise chain on the client instance
      const run = async () => {
        const localSet = new Set<string>(readLocal());
        if (followed) localSet.add(threadId);
        else localSet.delete(threadId);
        const optimisticNext = Array.from(localSet);
        try {
          localStorage.setItem(storageKey, JSON.stringify(optimisticNext));
        } catch {
          // Ignore
        }

        let existingPrefs: Record<string, any> = {};
        try {
          existingPrefs = (await account.getPrefs()) || {};
        } catch {
          existingPrefs = {};
        }
        const serverSet = new Set<string>(
          Array.isArray(existingPrefs.followedThreadIds)
            ? existingPrefs.followedThreadIds.map(String).filter(Boolean)
            : optimisticNext
        );
        if (followed) serverSet.add(threadId);
        else serverSet.delete(threadId);
        const next = Array.from(serverSet);
        try {
          localStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
          // Ignore
        }
        try {
          await account.updatePrefs({ ...existingPrefs, followedThreadIds: next });
        } catch {
          // Local cache remains authoritative if prefs update fails
        }
        return next;
      };
      const queued = (followSyncChain = followSyncChain.then(run, run));
      return queued;
    },

    async toggleConversationPref(conversationId, field, active) {
      if (!currentUser) return;
      const conv = conversationsCache.get(conversationId);
      if (!conv) return;

      if (!hasConversationsTable || !config.conversationsCollectionId.trim()) {
        const keyMap = { pinnedBy: 'pinned', mutedBy: 'muted', archivedBy: 'archived' } as const;
        saveLocalPref(conversationId, keyMap[field], active);
        const set = new Set(conv[field]);
        if (active) set.add(currentUser.id);
        else set.delete(currentUser.id);
        conversationsCache.set(conversationId, { ...conv, [field]: Array.from(set) });
        return;
      }

      const set = new Set(conv[field]);
      if (active) set.add(currentUser.id);
      else set.delete(currentUser.id);
      await writeRowResilient('update', config.conversationsCollectionId, conversationId, {
        [field]: Array.from(set),
      });
    },

    async clearConversation(conversationId) {
      const existing = await listRows(config.messagesCollectionId, [
        Query.equal('conversationId', conversationId),
        Query.limit(100),
      ]);
      for (const row of existing) {
        await deleteRow(config.messagesCollectionId, row.$id);
        messagesCache.delete(row.$id);
      }
      if (hasConversationsTable && config.conversationsCollectionId.trim()) {
        await updateRow(config.conversationsCollectionId, conversationId, {
          lastMessageText: '',
          lastMessageSenderId: '',
        });
      }
    },

    async sendMessage(input: SendMessageInput) {
      if (!currentUser) throw new Error('Not signed in.');
      const now = new Date().toISOString();
      const rowId = input.id.replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 36) || ID.unique();
      try {
        const isRssBot = Boolean(input.attachment?.rss?.isRss);
        const isAiBot = Boolean(input.attachment?.bot?.isBot);
        const created = await writeRowResilient('create', config.messagesCollectionId, rowId, {
          conversationId: input.conversationId,
          senderId: currentUser.id,
          senderName: isRssBot
            ? input.attachment!.rss!.sourceName || currentUser.name
            : isAiBot
              ? input.attachment!.bot!.botName || 'AI Bot'
              : currentUser.name,
          text: input.text,
          type: input.type,
          attachmentJson: input.attachment ? JSON.stringify(input.attachment) : '',
          replyToId: input.replyToId || '',
          replyPreview: input.replyPreview || '',
          replySenderName: input.replySenderName || '',
          reactionsJson: (() => {
            const meta: Record<string, any> = {};
            if (isRssBot || isAiBot || (input.type === 'text' && input.deleteAfterViewing === false)) {
              meta.__keep = true;
            }
            if (input.forwarded) {
              meta.__fwd = {
                forwarded: true,
                from: input.forwardedFromName ? input.forwardedFromName.slice(0, 80) : undefined,
              };
            }
            return JSON.stringify(meta);
          })(),
          readBy: [currentUser.id],
          starredBy: [],
          edited: false,
          deleted: false,
          createdAt: now,
        });
        const mapped = mapMessage(created);
        messagesCache.set(mapped.id, mapped);

        // Keep Snaps strictly out of main chat previews — they are viewed on the profile icon
        if (!mapped.attachment?.snap?.isSnap) {
          if (hasConversationsTable && config.conversationsCollectionId.trim()) {
            await updateRow(config.conversationsCollectionId, input.conversationId, {
              lastMessageText: previewText(mapped),
              lastMessageSenderId: currentUser.id,
              lastMessageAt: now,
              lastMessageStatus: 'sent',
            });
          } else {
            const conv = conversationsCache.get(input.conversationId);
            if (conv) {
              conversationsCache.set(conv.id, {
                ...conv,
                lastMessageText: previewText(mapped),
                lastMessageSenderId: currentUser.id,
                lastMessageAt: now,
                lastMessageStatus: 'sent',
              });
            }
          }
        }
        return mapped;
      } catch (err) {
        throw friendlyAppwriteError(err, 'Sending message');
      }
    },

    async editMessage(messageId, text) {
      const msg = messagesCache.get(messageId);
      if (!msg || !currentUser || msg.senderId !== currentUser.id) return;
      const cleanText = text.trim();
      if (!cleanText) return;
      await updateRow(config.messagesCollectionId, messageId, { text: cleanText, edited: true });
      if (hasConversationsTable && config.conversationsCollectionId.trim()) {
        const conv = conversationsCache.get(msg.conversationId);
        if (conv && conv.lastMessageSenderId === currentUser.id) {
          await updateRow(config.conversationsCollectionId, conv.id, {
            lastMessageText: previewText({ ...msg, text: cleanText }),
          });
        }
      }
    },

    async deleteMessage(messageId) {
      const msg = messagesCache.get(messageId);
      if (!msg || !currentUser || msg.senderId !== currentUser.id) return;
      await updateRow(config.messagesCollectionId, messageId, {
        deleted: true,
        text: '',
        attachmentJson: '',
      });
      if (hasConversationsTable && config.conversationsCollectionId.trim()) {
        const conv = conversationsCache.get(msg.conversationId);
        if (conv) {
          await updateRow(config.conversationsCollectionId, conv.id, {
            lastMessageText: 'This message was deleted',
          });
        }
      }
    },

    async toggleReaction(messageId, emoji) {
      if (!currentUser) return;
      const msg = messagesCache.get(messageId);
      if (!msg || msg.deleted) return;
      const nextReactions: Record<string, any> = { ...msg.reactions };
      const users = new Set(nextReactions[emoji] || []);
      if (users.has(currentUser.id)) users.delete(currentUser.id);
      else users.add(currentUser.id);
      if (users.size === 0) delete nextReactions[emoji];
      else nextReactions[emoji] = Array.from(users);
      if (msg.type === 'text' && msg.deleteAfterViewing === false) nextReactions.__keep = true;
      if (msg.expiredBy && msg.expiredBy.length > 0) nextReactions.__expiredBy = msg.expiredBy;
      if (msg.pinned) nextReactions.__pin = { pinned: true, by: msg.pinnedBy, at: msg.pinnedAt };
      if (msg.forwarded) nextReactions.__fwd = { forwarded: true, from: msg.forwardedFromName };
      await updateRow(config.messagesCollectionId, messageId, {
        reactionsJson: JSON.stringify(nextReactions),
      });
    },

    async toggleStar(messageId) {
      if (!currentUser) return;
      const msg = messagesCache.get(messageId);
      if (!msg) return;
      const set = new Set(msg.starredBy);
      if (set.has(currentUser.id)) set.delete(currentUser.id);
      else set.add(currentUser.id);
      await writeRowResilient('update', config.messagesCollectionId, messageId, {
        starredBy: Array.from(set),
      });
    },

    async togglePinMessage(messageId) {
      if (!currentUser) return;
      const msg = messagesCache.get(messageId);
      if (!msg || msg.deleted) return;
      const nextPinned = !msg.pinned;
      const nextReactions: Record<string, any> = { ...msg.reactions };
      if (msg.type === 'text' && (msg.deleteAfterViewing === false || nextPinned)) {
        nextReactions.__keep = true;
      }
      if (msg.expiredBy && msg.expiredBy.length > 0) nextReactions.__expiredBy = msg.expiredBy;
      if (nextPinned) {
        nextReactions.__pin = { pinned: true, by: currentUser.id, at: new Date().toISOString() };
      }
      if (msg.forwarded) nextReactions.__fwd = { forwarded: true, from: msg.forwardedFromName };
      await updateRow(config.messagesCollectionId, messageId, {
        reactionsJson: JSON.stringify(nextReactions),
      });
    },

    async votePoll(messageId, optionId) {
      if (!currentUser) return;
      const msg = messagesCache.get(messageId);
      if (!msg || msg.deleted || !msg.attachment?.poll?.isPoll || msg.attachment.poll.closed) return;
      const poll = msg.attachment.poll;
      const nextOptions = poll.options.map((opt) => {
        const hasVote = opt.votes.includes(currentUser!.id);
        if (opt.id === optionId) {
          return {
            ...opt,
            votes: hasVote
              ? opt.votes.filter((uid) => uid !== currentUser!.id)
              : [...opt.votes, currentUser!.id],
          };
        }
        return poll.allowMultiple
          ? opt
          : { ...opt, votes: opt.votes.filter((uid) => uid !== currentUser!.id) };
      });
      const nextAttachment: MessageAttachment = {
        ...msg.attachment,
        poll: { ...poll, options: nextOptions },
      };
      await updateRow(config.messagesCollectionId, messageId, {
        attachmentJson: JSON.stringify(nextAttachment),
      });
    },

    async closePoll(messageId) {
      if (!currentUser) return;
      const msg = messagesCache.get(messageId);
      if (!msg || msg.deleted || !msg.attachment?.poll?.isPoll || msg.senderId !== currentUser.id) return;
      const nextAttachment: MessageAttachment = {
        ...msg.attachment,
        poll: { ...msg.attachment.poll, closed: true },
      };
      await updateRow(config.messagesCollectionId, messageId, {
        attachmentJson: JSON.stringify(nextAttachment),
      });
    },

    async updateDatabase(messageId, database) {
      if (!currentUser) return;
      const msg = messagesCache.get(messageId);
      if (!msg || msg.deleted || !msg.attachment?.database?.isDatabase) return;
      const nextAttachment: MessageAttachment = {
        ...msg.attachment,
        database,
      };
      messagesCache.set(messageId, { ...msg, attachment: nextAttachment });
      await updateRow(config.messagesCollectionId, messageId, {
        attachmentJson: JSON.stringify(nextAttachment),
      });
    },

    async markConversationRead(conversationId) {
      if (!currentUser) return;
      const unread = Array.from(messagesCache.values()).filter(
        (m) =>
          m.conversationId === conversationId &&
          !m.attachment?.snap?.isSnap &&
          !m.readBy.includes(currentUser!.id)
      );
      if (unread.length === 0) return;
      for (const m of unread) {
        const nextRead = Array.from(new Set([...m.readBy, currentUser.id]));
        m.readBy = nextRead;
        try {
          await writeRowResilient('update', config.messagesCollectionId, m.id, { readBy: nextRead });
        } catch {
          // Ignore if column absent
        }
      }
      if (hasConversationsTable && config.conversationsCollectionId.trim()) {
        const conv = conversationsCache.get(conversationId);
        if (conv && conv.lastMessageSenderId && conv.lastMessageSenderId !== currentUser.id) {
          await updateRow(config.conversationsCollectionId, conversationId, { lastMessageStatus: 'read' });
        }
      }
    },

    async recordSnapView(messageId, action) {
      if (!currentUser) return null;
      const cached = messagesCache.get(messageId);
      if (!cached || !cached.attachment?.snap?.isSnap) return null;
      const snap = cached.attachment.snap;
      const prevViews = snap.views[currentUser.id] || 0;
      const replayedSet = new Set(snap.replayedBy || []);

      if (action === 'replay') {
        if (replayedSet.has(currentUser.id) || prevViews >= 2) return cached;
        replayedSet.add(currentUser.id);
      } else if (prevViews >= 1) {
        return cached;
      }

      const nextViews = { ...snap.views, [currentUser.id]: prevViews + 1 };
      const nextMax = Math.max(snap.maxViews || 1, action === 'replay' ? 2 : 1);
      const nextSnap = {
        ...snap,
        maxViews: nextMax,
        views: nextViews,
        replayedBy: Array.from(replayedSet),
      };
      const conv = conversationsCache.get(cached.conversationId);
      const recipients = conv
        ? conv.participantIds.filter((id) => id !== cached.senderId)
        : [currentUser.id];
      const allFullyViewed =
        recipients.length > 0 &&
        recipients.every((uid) => {
          const v = nextViews[uid] || 0;
          return v >= 2 || (v >= 1 && replayedSet.has(uid));
        });

      const nextAttachment: MessageAttachment = {
        ...cached.attachment,
        url: allFullyViewed ? '' : cached.attachment.url,
        snap: nextSnap,
      };
      const nextRead = Array.from(new Set([...cached.readBy, currentUser.id]));
      try {
        const updated = await writeRowResilient('update', config.messagesCollectionId, messageId, {
          attachmentJson: JSON.stringify(nextAttachment),
          readBy: nextRead,
        });
        const mapped = mapMessage(updated);
        messagesCache.set(mapped.id, mapped);
        return mapped;
      } catch (err) {
        console.warn('Could not persist snap view:', err);
        const localUpdated: ChatMessage = { ...cached, attachment: nextAttachment, readBy: nextRead };
        messagesCache.set(localUpdated.id, localUpdated);
        return localUpdated;
      }
    },

    async expireViewedMessages(conversationId, messageIds) {
      if (!currentUser || messageIds.length === 0) return;
      const conv = conversationsCache.get(conversationId);
      const isDirect = !conv || conv.type === 'direct';
      for (const msgId of messageIds) {
        const msg = messagesCache.get(msgId);
        if (!msg || msg.deleted || msg.type !== 'text') continue;
        if (msg.deleteAfterViewing === false) continue;
        if (msg.starredBy.includes(currentUser.id)) continue;

        const nextExpired = Array.from(new Set([...(msg.expiredBy || []), currentUser.id]));
        const nextMeta: Record<string, any> = {
          ...msg.reactions,
          __expiredBy: nextExpired,
        };
        const shouldEraseContent = isDirect && msg.senderId !== currentUser.id;
        try {
          if (shouldEraseContent) {
            await updateRow(config.messagesCollectionId, msgId, {
              deleted: true,
              text: '',
              reactionsJson: JSON.stringify(nextMeta),
            });
            messagesCache.set(msgId, { ...msg, deleted: true, text: '', expiredBy: nextExpired });
          } else {
            await updateRow(config.messagesCollectionId, msgId, {
              reactionsJson: JSON.stringify(nextMeta),
            });
            messagesCache.set(msgId, { ...msg, expiredBy: nextExpired });
          }
        } catch (err) {
          console.warn('Could not expire viewed message:', msgId, err);
          messagesCache.set(msgId, { ...msg, expiredBy: nextExpired });
        }
      }
    },

    async sendTyping(conversationId, isTyping) {
      if (!currentUser || !hasConversationsTable || !config.conversationsCollectionId.trim()) return;
      try {
        const doc = await getRow(config.conversationsCollectionId, conversationId);
        const typingMap = safeParseJson<Record<string, { name: string; at: number }>>(doc.typingJson, {});
        if (isTyping) typingMap[currentUser.id] = { name: currentUser.name, at: Date.now() };
        else delete typingMap[currentUser.id];
        await updateRow(config.conversationsCollectionId, conversationId, {
          typingJson: JSON.stringify(typingMap),
        });
      } catch {
        // Ignore transient typing sync errors
      }
    },

    async uploadAttachment(file, duration) {
      if (!config.bucketId.trim()) {
        throw new Error('Add a Storage Bucket ID in Appwrite Settings to upload files.');
      }
      try {
        const uploaded = await storage.createFile(config.bucketId, ID.unique(), file);
        const url = storage.getFileView(config.bucketId, uploaded.$id);
        return {
          id: uploaded.$id,
          name: file.name || 'Attachment',
          mimeType: file.type || 'application/octet-stream',
          size: file.size,
          url,
          duration,
        };
      } catch (err) {
        throw friendlyAppwriteError(err, 'File upload');
      }
    },

    async listProfilePosts() {
      try {
        const rows = await listRows(config.messagesCollectionId, [
          Query.equal('conversationId', PROFILE_POSTS_CONV_ID),
          Query.limit(100),
        ]);
        return rows
          .filter((r) => !r.deleted)
          .map(mapProfilePost)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      } catch (err) {
        console.warn('Could not load profile posts:', err);
        return [];
      }
    },

    async createProfilePost(caption, file) {
      if (!currentUser) throw new Error('Not signed in.');
      const cleanCaption = caption.trim();
      if (!cleanCaption && !file) {
        throw new Error('Add a photo or write something to share.');
      }
      let media: MessageAttachment | undefined;
      if (file) {
        if (!config.bucketId.trim()) {
          throw new Error('Add a Storage Bucket ID in Appwrite Settings to share photos.');
        }
        try {
          const uploaded = await storage.createFile(config.bucketId, ID.unique(), file);
          const url = storage.getFileView(config.bucketId, uploaded.$id);
          media = {
            id: uploaded.$id,
            name: file.name || 'post-image',
            mimeType: file.type || 'image/jpeg',
            size: file.size,
            url,
          };
        } catch (err) {
          throw friendlyAppwriteError(err, 'Uploading photo');
        }
      }
      const now = new Date().toISOString();
      try {
        const created = await writeRowResilient('create', config.messagesCollectionId, ID.unique(), {
          conversationId: PROFILE_POSTS_CONV_ID,
          senderId: currentUser.id,
          senderName: currentUser.name,
          text: cleanCaption,
          type: media ? (media.mimeType.startsWith('image/') ? 'image' : 'file') : 'text',
          attachmentJson: media ? JSON.stringify(media) : '',
          replyToId: '',
          replyPreview: '',
          replySenderName: '',
          reactionsJson: JSON.stringify({ like: [] }),
          readBy: [currentUser.id],
          starredBy: [],
          edited: false,
          deleted: false,
          createdAt: now,
        });
        return mapProfilePost(created);
      } catch (err) {
        throw friendlyAppwriteError(err, 'Sharing post');
      }
    },

    async toggleLikeProfilePost(postId) {
      if (!currentUser) return null;
      try {
        const doc = await getRow(config.messagesCollectionId, postId);
        const reactions = safeParseJson<Record<string, string[]>>(doc.reactionsJson, {});
        const set = new Set<string>(Array.isArray(reactions.like) ? reactions.like.map(String) : []);
        if (set.has(currentUser.id)) set.delete(currentUser.id);
        else set.add(currentUser.id);
        const nextReactions = { ...reactions, like: Array.from(set) };
        const updated = await updateRow(config.messagesCollectionId, postId, {
          reactionsJson: JSON.stringify(nextReactions),
        });
        return mapProfilePost(updated);
      } catch (err) {
        console.warn('Could not toggle like on post:', err);
        return null;
      }
    },

    async deleteProfilePost(postId) {
      if (!currentUser) return;
      try {
        await updateRow(config.messagesCollectionId, postId, {
          deleted: true,
          text: '',
          attachmentJson: '',
        });
      } catch (err) {
        throw friendlyAppwriteError(err, 'Deleting post');
      }
    },

    async listStatuses() {
      try {
        const rows = await listRows(config.messagesCollectionId, [
          Query.equal('conversationId', STATUSES_CONV_ID),
          Query.limit(100),
        ]);
        const now = Date.now();
        return rows
          .filter((r) => !r.deleted)
          .map(mapUserStatus)
          .filter((s) => new Date(s.expiresAt).getTime() > now)
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      } catch (err) {
        console.warn('Could not load statuses:', err);
        return [];
      }
    },

    async createStatus({ caption, file, bgColor = 'obsidian' }) {
      if (!currentUser) throw new Error('Not signed in.');
      const cleanCaption = caption.trim();
      if (!cleanCaption && !file) {
        throw new Error('Add a photo, video, or write a status update.');
      }
      let media: MessageAttachment | undefined;
      if (file) {
        if (!config.bucketId.trim()) {
          throw new Error('Add a Storage Bucket ID in Appwrite Settings to share media status.');
        }
        try {
          const uploaded = await storage.createFile(config.bucketId, ID.unique(), file);
          const url = storage.getFileView(config.bucketId, uploaded.$id);
          media = {
            id: uploaded.$id,
            name: file.name || 'status-media',
            mimeType: file.type || 'image/jpeg',
            size: file.size,
            url,
          };
        } catch (err) {
          throw friendlyAppwriteError(err, 'Uploading status media');
        }
      }
      const now = new Date().toISOString();
      try {
        const created = await writeRowResilient('create', config.messagesCollectionId, ID.unique(), {
          conversationId: STATUSES_CONV_ID,
          senderId: currentUser.id,
          senderName: currentUser.name,
          text: cleanCaption,
          type: media ? (media.mimeType.startsWith('image/') ? 'image' : 'file') : 'text',
          attachmentJson: media ? JSON.stringify(media) : '',
          replyToId: '',
          replyPreview: bgColor,
          replySenderName: '',
          reactionsJson: JSON.stringify({ like: [] }),
          readBy: [currentUser.id],
          starredBy: [],
          edited: false,
          deleted: false,
          createdAt: now,
        });
        return mapUserStatus(created);
      } catch (err) {
        throw friendlyAppwriteError(err, 'Sharing status');
      }
    },

    async markStatusViewed(statusId) {
      if (!currentUser) return null;
      try {
        const doc = await getRow(config.messagesCollectionId, statusId);
        const existing = parseStringArray(doc.readBy);
        if (existing.includes(currentUser.id)) return mapUserStatus(doc);
        const updated = await updateRow(config.messagesCollectionId, statusId, {
          readBy: Array.from(new Set([...existing, currentUser.id])),
        });
        return mapUserStatus(updated);
      } catch (err) {
        console.warn('Could not mark status viewed:', err);
        return null;
      }
    },

    async toggleLikeStatus(statusId) {
      if (!currentUser) return null;
      try {
        const doc = await getRow(config.messagesCollectionId, statusId);
        const reactions = safeParseJson<Record<string, string[]>>(doc.reactionsJson, {});
        const set = new Set<string>(Array.isArray(reactions.like) ? reactions.like.map(String) : []);
        if (set.has(currentUser.id)) set.delete(currentUser.id);
        else set.add(currentUser.id);
        const updated = await updateRow(config.messagesCollectionId, statusId, {
          reactionsJson: JSON.stringify({ ...reactions, like: Array.from(set) }),
        });
        return mapUserStatus(updated);
      } catch (err) {
        console.warn('Could not toggle like on status:', err);
        return null;
      }
    },

    async deleteStatus(statusId) {
      if (!currentUser) return;
      try {
        await updateRow(config.messagesCollectionId, statusId, {
          deleted: true,
          text: '',
          attachmentJson: '',
        });
      } catch (err) {
        throw friendlyAppwriteError(err, 'Deleting status');
      }
    },

    async sendCallSignal(signal) {
      const me = currentUser;
      if (!me) return;
      const nowIso = new Date().toISOString();
      const baseSigId = signal.signalId.replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 24) || ID.unique().slice(0, 20);
      const envelope = {
        signalId: signal.signalId,
        type: signal.type,
        fromUserId: me.id,
        targetUserIds: signal.targetUserIds,
        toUserId: signal.toUserId,
        payload: signal.payload,
        createdAt: nowIso,
      };
      const serialized = JSON.stringify(envelope);

      const writeSignalRow = async (rowId: string, textLabel: string, attachmentJson: string, ttlMs: number) => {
        await writeRowResilient('create', config.messagesCollectionId, rowId, {
          conversationId: CALL_SIGNAL_CONV_ID,
          senderId: me.id,
          senderName: me.name,
          text: textLabel,
          type: 'text',
          attachmentJson,
          replyToId: '',
          replyPreview: '',
          replySenderName: '',
          reactionsJson: '{}',
          readBy: [me.id],
          starredBy: [],
          edited: false,
          deleted: false,
          createdAt: nowIso,
        });
        setTimeout(() => {
          deleteRow(config.messagesCollectionId, rowId).catch(() => {});
        }, ttlMs);
      };

      const writeChunked = async () => {
        const CHUNK_SIZE = 700;
        const parts: string[] = [];
        for (let i = 0; i < serialized.length; i += CHUNK_SIZE) {
          parts.push(serialized.slice(i, i + CHUNK_SIZE));
        }
        const callId = String(signal.payload?.callId || '');
        await Promise.all(
          parts.map((data, idx) => {
            const chunkRowId = `cc_${baseSigId.slice(0, 22)}_${idx}`;
            const chunkEnv = {
              signalId: `${signal.signalId}_c${idx}`,
              type: 'call:chunk',
              fromUserId: me.id,
              targetUserIds: signal.targetUserIds,
              toUserId: signal.toUserId,
              payload: {
                parentId: signal.signalId,
                callId,
                idx,
                total: parts.length,
                data,
              },
              createdAt: nowIso,
            };
            return writeSignalRow(chunkRowId, 'call:chunk', JSON.stringify(chunkEnv), 40_000);
          })
        );
      };

      try {
        const rowId = `cs_${baseSigId.slice(0, 30)}`;
        const ttlMs = signal.type === 'call:invite' ? CALL_SIGNAL_TTL_MS + 10_000 : 35_000;
        if (serialized.length > 7500) {
          await writeChunked();
        } else {
          try {
            await writeSignalRow(rowId, signal.type, serialized, ttlMs);
          } catch (directErr) {
            const errMsg = directErr instanceof Error ? directErr.message : String(directErr);
            if (/longer than|max|length|invalid type|size|limit/i.test(errMsg) && serialized.length > 700) {
              await writeChunked();
            } else {
              throw directErr;
            }
          }
        }
        // Keep polling rapidly throughout call negotiation so dropped realtime events never stall calls
        if (
          signal.type === 'call:invite' ||
          signal.type === 'call:accept' ||
          signal.type === 'call:offer' ||
          signal.type === 'call:answer' ||
          signal.type === 'call:ice-batch'
        ) {
          startCallSignalPollingBurst();
          setTimeout(() => {
            pollRecentCallSignals().catch(() => {});
          }, 800);
        } else if (signal.type === 'call:hangup' || signal.type === 'call:ended') {
          stopCallSignalPollingBurst();
        }
      } catch (err) {
        console.warn('Could not relay call signal via Appwrite:', signal.type, err);
        throw err;
      }
    },

    subscribe(callbacks: RealtimeCallbacks) {
      isDisposed = false;
      activeCallbacks = callbacks;
      if (currentUser) {
        ensureRealtimeStarted();
        pollRecentCallSignals().catch(() => {});
      }
      return () => {
        activeCallbacks = null;
        stopRealtime();
      };
    },

    disconnect() {
      isDisposed = true;
      activeCallbacks = null;
      stopRealtime();
    },
  };
}
