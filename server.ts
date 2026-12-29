import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import express from 'express';
import * as webpush from 'web-push';
import { WebSocket, WebSocketServer } from 'ws';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const STORE_PATH = path.join(DATA_DIR, 'relay-store.json');
const VAPID_PATH = path.join(DATA_DIR, 'vapid-keys.json');
const PUSH_SUBS_PATH = path.join(DATA_DIR, 'push-subscriptions.json');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

interface StoredPushSubscription {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  updatedAt: string;
}

interface PushKeys {
  publicKey: string;
  privateKey: string;
}

function loadOrCreateVapidKeys(): PushKeys {
  const envPublic = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const envPrivate = (process.env.VAPID_PRIVATE_KEY || '').trim();
  if (envPublic && envPrivate) {
    return { publicKey: envPublic, privateKey: envPrivate };
  }
  try {
    if (fs.existsSync(VAPID_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(VAPID_PATH, 'utf8'));
      if (parsed?.publicKey && parsed?.privateKey) {
        return { publicKey: String(parsed.publicKey), privateKey: String(parsed.privateKey) };
      }
    }
  } catch {
    // Regenerate below if unreadable
  }
  const generated = webpush.generateVAPIDKeys();
  try {
    fs.writeFileSync(VAPID_PATH, JSON.stringify(generated, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to persist VAPID keys:', err);
  }
  return generated;
}

const vapidKeys = loadOrCreateVapidKeys();
const vapidSubject = (process.env.VAPID_SUBJECT || 'mailto:notifications@gvone.app').trim();
let webPushReady = false;
try {
  webpush.setVapidDetails(vapidSubject, vapidKeys.publicKey, vapidKeys.privateKey);
  webPushReady = true;
} catch (err) {
  console.error('Web Push initialization failed:', err);
}

function loadPushSubscriptions(): Record<string, StoredPushSubscription[]> {
  try {
    if (fs.existsSync(PUSH_SUBS_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(PUSH_SUBS_PATH, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        return parsed as Record<string, StoredPushSubscription[]>;
      }
    }
  } catch {
    // Start empty
  }
  return {};
}

const pushSubscriptions: Record<string, StoredPushSubscription[]> = loadPushSubscriptions();

function persistPushSubscriptions() {
  try {
    const tmp = `${PUSH_SUBS_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(pushSubscriptions), 'utf8');
    fs.renameSync(tmp, PUSH_SUBS_PATH);
  } catch (err) {
    console.error('Failed to persist push subscriptions:', err);
  }
}

function isValidPushSubscription(raw: unknown): raw is { endpoint: string; keys: { p256dh: string; auth: string } } {
  if (!raw || typeof raw !== 'object') return false;
  const sub = raw as Record<string, any>;
  if (typeof sub.endpoint !== 'string' || sub.endpoint.length > 2048) return false;
  let parsed: URL;
  try {
    parsed = new URL(sub.endpoint);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  if (!sub.keys || typeof sub.keys !== 'object') return false;
  if (typeof sub.keys.p256dh !== 'string' || sub.keys.p256dh.length < 16 || sub.keys.p256dh.length > 512) return false;
  if (typeof sub.keys.auth !== 'string' || sub.keys.auth.length < 8 || sub.keys.auth.length > 256) return false;
  return true;
}

interface WebPushPayload {
  title: string;
  body: string;
  conversationId?: string;
  messageId?: string;
  icon?: string;
  tag?: string;
  force?: boolean;
  skipWhenFocused?: boolean;
  kind?: 'message' | 'call' | 'missed_call' | 'call_ended';
  callId?: string;
  callType?: 'audio' | 'video';
  callerId?: string;
  callerName?: string;
  isGroup?: boolean;
  requireInteraction?: boolean;
  ttl?: number;
}

async function sendWebPushToUser(userId: string, payload: WebPushPayload): Promise<number> {
  if (!webPushReady) return 0;
  const list = pushSubscriptions[userId];
  if (!Array.isArray(list) || list.length === 0) return 0;

  const kind = payload.kind || 'message';
  const jsonPayload = JSON.stringify({
    kind,
    title: payload.title.slice(0, 120),
    body: payload.body.slice(0, 240),
    conversationId: payload.conversationId || '',
    messageId: payload.messageId || '',
    callId: payload.callId || '',
    callType: payload.callType || '',
    callerId: payload.callerId || '',
    callerName: payload.callerName ? payload.callerName.slice(0, 80) : '',
    isGroup: Boolean(payload.isGroup),
    icon: payload.icon || './pwa-192x192.png',
    tag:
      payload.tag ||
      (payload.callId
        ? `gvone_call_${payload.callId}`
        : payload.conversationId
          ? `gvone_conv_${payload.conversationId}`
          : 'gvone_push'),
    requireInteraction: Boolean(payload.requireInteraction),
    skipWhenFocused: Boolean(payload.skipWhenFocused),
    force: Boolean(payload.force),
    timestamp: Date.now(),
  });

  const staleEndpoints = new Set<string>();
  let sentCount = 0;
  const ttl =
    typeof payload.ttl === 'number' && payload.ttl > 0
      ? Math.min(86400, Math.round(payload.ttl))
      : kind === 'call'
        ? 60
        : kind === 'call_ended'
          ? 60
          : 86400;

  await Promise.all(
    list.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: sub.keys,
          },
          jsonPayload,
          {
            TTL: ttl,
            urgency: 'high',
          }
        );
        sentCount += 1;
      } catch (err: any) {
        const statusCode = Number(err?.statusCode || 0);
        if (statusCode === 404 || statusCode === 410) {
          staleEndpoints.add(sub.endpoint);
        }
      }
    })
  );

  if (staleEndpoints.size > 0) {
    pushSubscriptions[userId] = list.filter((sub) => !staleEndpoints.has(sub.endpoint));
    if (pushSubscriptions[userId].length === 0) {
      delete pushSubscriptions[userId];
    }
    persistPushSubscriptions();
  }

  return sentCount;
}

async function sendIncomingCallPush(
  targetIds: string[],
  session: ActiveCallSession
): Promise<{ pushSentCount: number; pushTargets: string[] }> {
  if (!webPushReady || targetIds.length === 0) {
    return { pushSentCount: 0, pushTargets: [] };
  }
  const typeLabel = session.callType === 'video' ? 'video' : 'voice';
  const title = session.isGroup
    ? `${session.conversationTitle || 'Group call'} · ${session.callerName}`
    : session.callerName || 'Incoming call';
  const body = session.isGroup
    ? `Incoming group ${typeLabel} call — tap to answer`
    : `Incoming ${typeLabel} call — tap to answer`;
  const icon =
    session.callerAvatarUrl && /^https?:\/\//i.test(session.callerAvatarUrl)
      ? session.callerAvatarUrl
      : './pwa-192x192.png';

  let pushSentCount = 0;
  const pushTargets: string[] = [];
  await Promise.all(
    Array.from(new Set(targetIds)).map(async (uid) => {
      const sent = await sendWebPushToUser(uid, {
        kind: 'call',
        title,
        body,
        conversationId: session.conversationId,
        callId: session.callId,
        callType: session.callType,
        callerId: session.callerId,
        callerName: session.callerName,
        isGroup: session.isGroup,
        icon,
        tag: `gvone_call_${session.callId}`,
        requireInteraction: true,
        force: true,
        ttl: 55,
      });
      if (sent > 0) {
        pushSentCount += sent;
        pushTargets.push(uid);
      }
    })
  );
  return { pushSentCount, pushTargets };
}

function sendCallEndedPush(
  targetIds: string[],
  session: ActiveCallSession,
  reason: 'ended' | 'missed' | 'canceled' | 'declined' | 'busy'
): void {
  if (!webPushReady || targetIds.length === 0) return;
  const typeLabel = session.callType === 'video' ? 'video' : 'voice';
  const isMissedLike = reason === 'missed' || reason === 'canceled';
  const icon =
    session.callerAvatarUrl && /^https?:\/\//i.test(session.callerAvatarUrl)
      ? session.callerAvatarUrl
      : './pwa-192x192.png';

  for (const uid of new Set(targetIds)) {
    if (uid === session.callerId) continue;
    if (session.acceptedIds.has(uid) || session.rejectedIds.has(uid)) continue;
    if (isMissedLike) {
      sendWebPushToUser(uid, {
        kind: 'missed_call',
        title: session.isGroup ? session.conversationTitle || 'Group call' : session.callerName || 'Missed call',
        body: `Missed ${typeLabel} call from ${session.callerName || 'someone'}`,
        conversationId: session.conversationId,
        callId: session.callId,
        callType: session.callType,
        callerId: session.callerId,
        callerName: session.callerName,
        isGroup: session.isGroup,
        icon,
        tag: `gvone_call_${session.callId}`,
        force: true,
        ttl: 86400,
      }).catch(() => {});
    } else {
      sendWebPushToUser(uid, {
        kind: 'call_ended',
        title: session.callerName || 'Call ended',
        body: 'Call ended',
        conversationId: session.conversationId,
        callId: session.callId,
        callType: session.callType,
        tag: `gvone_call_${session.callId}`,
        ttl: 30,
      }).catch(() => {});
    }
  }
}

function sendPushForMessage(conv: StoredConversation, message: StoredMessage): void {
  if (!webPushReady || message.deleted) return;
  if (message.attachment?.rss?.isRss || message.attachment?.bot?.isBot) return;

  const isGroup = conv.type === 'group';
  const sender = store.users.find((u) => u.id === message.senderId);
  const senderName = sender?.name || message.senderName || 'New message';
  const title = isGroup ? `${conv.title || 'Group'} · ${senderName}` : senderName;
  const body = computeMessagePreview(message) || 'New message';
  const mutedSet = new Set(Array.isArray(conv.mutedBy) ? conv.mutedBy : []);

  const recipients = conv.participantIds.filter(
    (pid) => pid !== message.senderId && !mutedSet.has(pid)
  );
  if (recipients.length === 0) return;

  for (const recipientId of recipients) {
    sendWebPushToUser(recipientId, {
      title,
      body,
      conversationId: conv.id,
      messageId: message.id,
      icon: (isGroup ? conv.avatarUrl : sender?.avatarUrl) || './pwa-192x192.png',
      tag: `gvone_conv_${conv.id}`,
    }).catch(() => {});
  }
}

interface StoredUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  about: string;
  avatarUrl: string;
  lastSeen: string;
  createdAt: string;
}

interface StoredConversation {
  id: string;
  type: 'direct' | 'group';
  title: string;
  description: string;
  avatarUrl: string;
  participantIds: string[];
  directKey: string;
  createdBy: string;
  lastMessageText: string;
  lastMessageSenderId: string;
  lastMessageAt: string;
  lastMessageStatus: 'sent' | 'delivered' | 'read';
  pinnedBy: string[];
  mutedBy: string[];
  archivedBy: string[];
  createdAt: string;
}

interface StoredSnapMeta {
  isSnap: true;
  mediaKind: 'image' | 'video';
  maxViews: number;
  views: Record<string, number>;
  replayedBy?: string[];
}

interface StoredRssMeta {
  isRss: true;
  guid: string;
  title: string;
  link: string;
  summary: string;
  sourceName: string;
  imageUrl?: string;
  pubDate?: string;
}

interface StoredBotMeta {
  isBot: true;
  provider: 'gemini' | 'openai' | 'mcp';
  botName: string;
  model?: string;
  toolName?: string;
  isError?: boolean;
}

interface StoredPollOption {
  id: string;
  text: string;
  votes: string[];
}

interface StoredPollMeta {
  isPoll: true;
  question: string;
  options: StoredPollOption[];
  allowMultiple: boolean;
  closed?: boolean;
}

interface StoredDatabaseStatus {
  id: string;
  label: string;
  tone: 'neutral' | 'blue' | 'green' | 'red';
}

interface StoredDatabaseRow {
  id: string;
  text: string;
  statusId: string;
  done: boolean;
  date?: string;
  updatedBy?: string;
  updatedAt?: string;
}

interface StoredDatabaseMeta {
  isDatabase: true;
  title: string;
  description?: string;
  statuses: StoredDatabaseStatus[];
  rows: StoredDatabaseRow[];
}

interface StoredNotionBlockMeta {
  isContent: true;
  align: 'left';
}

interface StoredAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  url: string;
  duration?: number;
  snap?: StoredSnapMeta;
  rss?: StoredRssMeta;
  bot?: StoredBotMeta;
  poll?: StoredPollMeta;
  database?: StoredDatabaseMeta;
  notionBlock?: StoredNotionBlockMeta;
  call?: {
    isCall: true;
    callType: 'audio' | 'video';
    status: 'completed' | 'missed' | 'declined' | 'canceled';
    durationSeconds?: number;
  };
}

interface StoredMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  text: string;
  type: 'text' | 'image' | 'file' | 'audio';
  attachment?: StoredAttachment;
  replyToId?: string;
  replyPreview?: string;
  replySenderName?: string;
  reactions: Record<string, string[]>;
  readBy: string[];
  starredBy: string[];
  edited: boolean;
  deleted: boolean;
  deleteAfterViewing?: boolean;
  expiredBy?: string[];
  pinned?: boolean;
  pinnedBy?: string;
  pinnedAt?: string;
  forwarded?: boolean;
  forwardedFromName?: string;
  createdAt: string;
}

interface StoredScheduledMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  text: string;
  sendAt: string;
  deleteAfterViewing?: boolean;
  poll?: StoredPollMeta;
  createdAt: string;
}

interface StoredPost {
  id: string;
  authorId: string;
  authorName: string;
  caption: string;
  media?: StoredAttachment;
  likes: string[];
  createdAt: string;
}

interface StoredStatus {
  id: string;
  authorId: string;
  authorName: string;
  caption: string;
  media?: StoredAttachment;
  bgColor?: string;
  viewedBy: string[];
  likes: string[];
  createdAt: string;
  expiresAt: string;
}

interface StoreState {
  users: StoredUser[];
  conversations: StoredConversation[];
  messages: StoredMessage[];
  posts: StoredPost[];
  statuses: StoredStatus[];
  scheduledMessages: StoredScheduledMessage[];
}

function loadStore(): StoreState {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
      return {
        users: Array.isArray(parsed.users) ? parsed.users : [],
        conversations: Array.isArray(parsed.conversations) ? parsed.conversations : [],
        messages: Array.isArray(parsed.messages) ? parsed.messages : [],
        posts: Array.isArray(parsed.posts) ? parsed.posts : [],
        statuses: Array.isArray(parsed.statuses) ? parsed.statuses : [],
        scheduledMessages: Array.isArray(parsed.scheduledMessages) ? parsed.scheduledMessages : [],
      };
    }
  } catch (err) {
    console.error('Failed to read relay store, starting fresh:', err);
  }
  return { users: [], conversations: [], messages: [], posts: [], statuses: [], scheduledMessages: [] };
}

const store = loadStore();
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      const tmp = `${STORE_PATH}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(store), 'utf8');
      fs.renameSync(tmp, STORE_PATH);
    } catch (err) {
      console.error('Failed to persist relay store:', err);
    }
  }, 150);
}

// Active WebSocket sockets mapped to user IDs
const socketUsers = new Map<WebSocket, string>();
const userSockets = new Map<string, Set<WebSocket>>();

// Dedicated WebRTC signaling sockets (supports both local mode and Appwrite mode)
const socketSignalUsers = new Map<WebSocket, string>();
const signalSockets = new Map<string, Set<WebSocket>>();

interface ActiveCallSession {
  callId: string;
  conversationId: string;
  callType: 'audio' | 'video';
  callerId: string;
  callerName: string;
  callerAvatarUrl: string;
  conversationTitle: string;
  isGroup: boolean;
  participantIds: string[];
  acceptedIds: Set<string>;
  rejectedIds: Set<string>;
  status: 'ringing' | 'active';
  createdAt: string;
  connectedAt?: string;
}

const activeCalls = new Map<string, ActiveCallSession>();
const recentlyEndedCalls = new Map<string, number>();
const RING_SESSION_TTL_MS = 55_000;
const ENDED_CALL_TTL_MS = 60_000;

// Clean up stale ringing sessions that never resolved (e.g. caller closed tab abruptly)
const callCleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [id, endedAt] of recentlyEndedCalls.entries()) {
    if (now - endedAt >= ENDED_CALL_TTL_MS) {
      recentlyEndedCalls.delete(id);
    }
  }
  for (const [callId, session] of activeCalls.entries()) {
    if (session.status !== 'ringing') continue;
    const ageMs = now - new Date(session.createdAt).getTime();
    if (ageMs >= RING_SESSION_TTL_MS) {
      const pendingTargets = session.participantIds.filter(
        (id) => id !== session.callerId && !session.acceptedIds.has(id) && !session.rejectedIds.has(id)
      );
      activeCalls.delete(callId);
      recentlyEndedCalls.set(callId, now);
      broadcastCallSignal(session.participantIds, {
        type: 'call:ended',
        payload: { callId: session.callId, reason: 'missed', durationSeconds: 0 },
      });
      sendCallEndedPush(pendingTargets, session, 'missed');
    }
  }
}, 5000);
callCleanupTimer.unref?.();

function getSignalUserId(ws: WebSocket): string | undefined {
  return socketSignalUsers.get(ws) || socketUsers.get(ws);
}

function isCallReachable(userId: string): boolean {
  const chatSet = userSockets.get(userId);
  const sigSet = signalSockets.get(userId);
  return Boolean((chatSet && chatSet.size > 0) || (sigSet && sigSet.size > 0));
}

function hasPushSubscription(userId: string): boolean {
  const list = pushSubscriptions[userId];
  return Array.isArray(list) && list.length > 0;
}

function broadcastCallSignal(targetUserIds: string[], payload: unknown, excludeWs?: WebSocket) {
  const data = JSON.stringify(payload);
  const deliveredSockets = new Set<WebSocket>();
  for (const uid of new Set(targetUserIds)) {
    const sets = [userSockets.get(uid), signalSockets.get(uid)];
    for (const set of sets) {
      if (!set) continue;
      for (const ws of set) {
        if (ws === excludeWs || deliveredSockets.has(ws)) continue;
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(data);
          deliveredSockets.add(ws);
        }
      }
    }
  }
}

function computeCallDurationSeconds(session: ActiveCallSession): number {
  if (!session.connectedAt) return 0;
  const ms = Date.now() - new Date(session.connectedAt).getTime();
  return Math.max(0, Math.round(ms / 1000));
}

function isUserOnline(userId: string): boolean {
  const set = userSockets.get(userId);
  return Boolean(set && set.size > 0);
}

function publicUser(u: StoredUser) {
  return {
    id: u.id,
    name: u.name,
    email: u.email || '',
    phone: u.phone || '',
    about: u.about,
    avatarUrl: u.avatarUrl,
    isOnline: isUserOnline(u.id),
    lastSeen: u.lastSeen,
  };
}

function sendJson(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastAll(payload: unknown) {
  const data = JSON.stringify(payload);
  for (const ws of socketUsers.keys()) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(data);
    }
  }
}

function broadcastToParticipants(participantIds: string[], payload: unknown) {
  const data = JSON.stringify(payload);
  const targets = new Set(participantIds);
  for (const uid of targets) {
    const sockets = userSockets.get(uid);
    if (!sockets) continue;
    for (const ws of sockets) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(data);
      }
    }
  }
}

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function computeMessagePreview(msg: { type: string; text: string; attachment?: StoredAttachment; deleted?: boolean }): string {
  if (msg.deleted) return 'This message was deleted';
  if (msg.attachment?.snap?.isSnap) {
    return msg.attachment.snap.mediaKind === 'video' ? 'Snap video' : 'Snap photo';
  }
  if (msg.attachment?.rss?.isRss) {
    return msg.attachment.rss.title || msg.text || 'New RSS article';
  }
  if (msg.attachment?.bot?.isBot) {
    return msg.text.slice(0, 120) || `${msg.attachment.bot.botName} replied`;
  }
  if (msg.attachment?.poll?.isPoll) {
    return `Poll: ${msg.attachment.poll.question}`.slice(0, 120);
  }
  if (msg.attachment?.database?.isDatabase) {
    return `Database: ${msg.attachment.database.title}`.slice(0, 120);
  }
  if (msg.attachment?.call?.isCall) {
    const label = msg.attachment.call.callType === 'video' ? 'Video call' : 'Voice call';
    if (msg.attachment.call.status === 'missed') return `Missed ${label.toLowerCase()}`;
    if (msg.attachment.call.status === 'declined') return `Declined ${label.toLowerCase()}`;
    if (msg.attachment.call.status === 'canceled') return `Canceled ${label.toLowerCase()}`;
    return label;
  }
  if (msg.type === 'image') return msg.text ? `Photo · ${msg.text}` : 'Photo';
  if (msg.type === 'audio') return 'Voice message';
  if (msg.type === 'file') return msg.attachment?.name || 'Document';
  return msg.text;
}

function sanitizePollInput(raw: any): StoredPollMeta | undefined {
  if (!raw || !raw.isPoll) return undefined;
  const question = sanitizeText(raw.question, 240);
  const rawOptions = Array.isArray(raw.options) ? raw.options : [];
  if (!question || rawOptions.length < 2) return undefined;
  const seen = new Set<string>();
  const options: StoredPollOption[] = [];
  for (const opt of rawOptions.slice(0, 10)) {
    const text = sanitizeText(opt?.text, 120);
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    options.push({
      id: sanitizeText(opt?.id, 40) || crypto.randomUUID().slice(0, 12),
      text,
      votes: [],
    });
  }
  if (options.length < 2) return undefined;
  return {
    isPoll: true,
    question,
    options,
    allowMultiple: Boolean(raw.allowMultiple),
    closed: false,
  };
}

const ALLOWED_MIME_PREFIXES = ['image/', 'audio/', 'video/', 'application/pdf', 'text/plain', 'application/zip', 'application/vnd.openxmlformats'];
const MIME_EXT_MAP: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'application/pdf': 'pdf',
  'text/plain': 'txt',
  'application/zip': 'zip',
};
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

function isAllowedMime(mime: string): boolean {
  return ALLOWED_MIME_PREFIXES.some((prefix) => mime.startsWith(prefix));
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '16mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, connectedClients: socketUsers.size, webPushReady });
  });

  const pushNotifyTimestamps = new Map<string, number[]>();
  function allowPushNotify(key: string): boolean {
    const now = Date.now();
    const recent = (pushNotifyTimestamps.get(key) || []).filter((t) => now - t < 10_000);
    if (recent.length >= 20) return false;
    recent.push(now);
    pushNotifyTimestamps.set(key, recent);
    return true;
  }

  app.get('/api/push/public-key', (_req, res) => {
    if (!webPushReady) {
      res.status(503).json({ error: 'Web Push is unavailable on this server.' });
      return;
    }
    res.json({ publicKey: vapidKeys.publicKey });
  });

  app.post('/api/push/subscribe', (req, res) => {
    const userId = sanitizeText(req.body?.userId, 120);
    const subscription = req.body?.subscription;
    if (!userId || !isValidPushSubscription(subscription)) {
      res.status(400).json({ error: 'Valid userId and HTTPS push subscription are required.' });
      return;
    }
    const existing = Array.isArray(pushSubscriptions[userId]) ? pushSubscriptions[userId] : [];
    const nextEntry: StoredPushSubscription = {
      endpoint: subscription.endpoint,
      keys: {
        p256dh: subscription.keys.p256dh,
        auth: subscription.keys.auth,
      },
      updatedAt: new Date().toISOString(),
    };
    const filtered = existing.filter((s) => s.endpoint !== nextEntry.endpoint);
    filtered.push(nextEntry);
    pushSubscriptions[userId] = filtered.slice(-10);
    persistPushSubscriptions();
    res.json({ ok: true, deviceCount: pushSubscriptions[userId].length });
  });

  app.post('/api/push/unsubscribe', (req, res) => {
    const userId = sanitizeText(req.body?.userId, 120);
    const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint.trim() : '';
    if (!userId || !endpoint) {
      res.status(400).json({ error: 'userId and endpoint are required.' });
      return;
    }
    const existing = pushSubscriptions[userId];
    if (Array.isArray(existing)) {
      pushSubscriptions[userId] = existing.filter((s) => s.endpoint !== endpoint);
      if (pushSubscriptions[userId].length === 0) {
        delete pushSubscriptions[userId];
      }
      persistPushSubscriptions();
    }
    res.json({ ok: true });
  });

  app.post('/api/push/test', async (req, res) => {
    const userId = sanitizeText(req.body?.userId, 120);
    if (!userId) {
      res.status(400).json({ error: 'userId is required.' });
      return;
    }
    if (!allowPushNotify(`test:${userId}`)) {
      res.status(429).json({ error: 'Too many test notifications. Try again shortly.' });
      return;
    }
    const title = sanitizeText(req.body?.title, 100) || 'Gvone Chat';
    const body = sanitizeText(req.body?.body, 220) || 'Background push alerts are working on this device.';
    const sent = await sendWebPushToUser(userId, {
      title,
      body,
      tag: 'gvone-test-push',
      force: true,
    });
    res.json({ ok: true, sent });
  });

  app.post('/api/push/notify', async (req, res) => {
    const senderId = sanitizeText(req.body?.senderId, 120);
    const conversationId = sanitizeText(req.body?.conversationId, 120);
    const messageId = sanitizeText(req.body?.messageId, 120) || undefined;
    const title = sanitizeText(req.body?.title, 120) || 'Gvone Chat';
    const body = sanitizeText(req.body?.body, 240) || 'New message';
    const iconRaw = sanitizeText(req.body?.icon, 500);
    const icon = iconRaw && /^https?:\/\//i.test(iconRaw) ? iconRaw : './pwa-192x192.png';
    const rawRecipients: unknown[] = Array.isArray(req.body?.recipientIds) ? req.body.recipientIds : [];
    const recipientIds = Array.from(
      new Set(
        rawRecipients
          .map((id) => sanitizeText(id, 120))
          .filter((id) => id && id !== senderId)
      )
    ).slice(0, 50);

    if (!senderId || !conversationId || recipientIds.length === 0) {
      res.json({ ok: true, sent: 0 });
      return;
    }
    if (!allowPushNotify(`msg:${senderId}`)) {
      res.status(429).json({ error: 'Rate limit exceeded.' });
      return;
    }

    let sent = 0;
    await Promise.all(
      recipientIds.map(async (rid) => {
        sent += await sendWebPushToUser(rid, {
          title,
          body,
          conversationId,
          messageId,
          icon,
          tag: `gvone_conv_${conversationId}`,
        });
      })
    );
    res.json({ ok: true, sent });
  });

  app.post('/api/push/call-alert', async (req, res) => {
    const callerId = sanitizeText(req.body?.callerId, 120);
    const callId = sanitizeText(req.body?.callId, 100);
    const conversationId = sanitizeText(req.body?.conversationId, 120);
    const callType: 'audio' | 'video' = req.body?.callType === 'video' ? 'video' : 'audio';
    const callerName = sanitizeText(req.body?.callerName, 80) || 'Caller';
    const callerAvatarUrl = sanitizeText(req.body?.callerAvatarUrl, 500);
    const conversationTitle = sanitizeText(req.body?.conversationTitle, 120) || callerName;
    const isGroup = Boolean(req.body?.isGroup);
    const rawTargets: unknown[] = Array.isArray(req.body?.targetUserIds) ? req.body.targetUserIds : [];
    const targetIds = Array.from(
      new Set(
        rawTargets
          .map((id) => sanitizeText(id, 120))
          .filter((id) => id && id !== callerId)
      )
    ).slice(0, 50);

    if (!callerId || !callId || !conversationId || targetIds.length === 0) {
      res.json({ ok: true, sent: 0, pushTargets: [] });
      return;
    }
    if (!allowPushNotify(`call:${callerId}`)) {
      res.status(429).json({ error: 'Rate limit exceeded.' });
      return;
    }
    const existing = activeCalls.get(callId);
    const session: ActiveCallSession = existing || {
      callId,
      conversationId,
      callType,
      callerId,
      callerName,
      callerAvatarUrl,
      conversationTitle,
      isGroup,
      participantIds: [callerId, ...targetIds],
      acceptedIds: new Set([callerId]),
      rejectedIds: new Set(),
      status: 'ringing',
      createdAt: new Date().toISOString(),
    };
    const { pushSentCount, pushTargets } = await sendIncomingCallPush(targetIds, session);
    res.json({ ok: true, sent: pushSentCount, pushTargets });
  });

  function decodeXmlEntities(input: string): string {
    return input
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&#(\d+);/g, (_m, dec) => {
        const code = Number(dec);
        return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
      })
      .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
        const code = parseInt(hex, 16);
        return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
      });
  }

  function stripHtmlTags(raw: string): string {
    return decodeXmlEntities(raw)
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function extractTagText(block: string, tagName: string): string {
    const escaped = tagName.replace(':', '\\:');
    const re = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'i');
    const m = block.match(re);
    return m ? decodeXmlEntities(m[1]).trim() : '';
  }

  function extractFirstImageUrl(block: string, rawDescription: string): string | undefined {
    const mediaMatch =
      block.match(/<media:(?:content|thumbnail)[^>]*\burl=["']([^"']+)["']/i) ||
      block.match(/<enclosure[^>]*\btype=["']image\/[^"']*["'][^>]*\burl=["']([^"']+)["']/i) ||
      block.match(/<enclosure[^>]*\burl=["']([^"']+)["'][^>]*\btype=["']image\/[^"']*["']/i);
    if (mediaMatch?.[1] && /^https?:\/\//i.test(mediaMatch[1])) return mediaMatch[1];
    const decodedDesc = decodeXmlEntities(rawDescription);
    const imgMatch = decodedDesc.match(/<img[^>]*\bsrc=["'](https?:\/\/[^"']+)["']/i);
    return imgMatch?.[1];
  }

  function isSafeExternalUrl(raw: string): URL | null {
    let parsed: URL;
    try {
      parsed = new URL(raw);
    } catch {
      return null;
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      /^\[?(?:fc|fd|fe80)/i.test(host)
    ) {
      return null;
    }
    return parsed;
  }

  function parseRssOrAtom(xml: string, fallbackUrl: string) {
    const items: Array<{
      guid: string;
      title: string;
      link: string;
      summary: string;
      imageUrl?: string;
      pubDate?: string;
    }> = [];

    const isAtom = /<feed[\s>]/i.test(xml) && /<entry[\s>]/i.test(xml);
    const feedTitle = stripHtmlTags(extractTagText(xml.split(/<(?:item|entry)[\s>]/i)[0] || xml, 'title')) || fallbackUrl;

    if (isAtom) {
      const entries = xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || [];
      for (const entry of entries.slice(0, 20)) {
        const title = stripHtmlTags(extractTagText(entry, 'title'));
        const altLink =
          entry.match(/<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["']/i)?.[1] ||
          entry.match(/<link[^>]*href=["']([^"']+)["']/i)?.[1] ||
          '';
        const link = decodeXmlEntities(altLink).trim();
        const rawSummary = extractTagText(entry, 'summary') || extractTagText(entry, 'content');
        const summary = stripHtmlTags(rawSummary).slice(0, 280);
        const pubDate = extractTagText(entry, 'published') || extractTagText(entry, 'updated') || undefined;
        const guid = stripHtmlTags(extractTagText(entry, 'id')) || link || title;
        const imageUrl = extractFirstImageUrl(entry, rawSummary);
        if (!title && !summary) continue;
        items.push({
          guid: guid.slice(0, 240),
          title: (title || 'Untitled article').slice(0, 220),
          link: /^https?:\/\//i.test(link) ? link : fallbackUrl,
          summary,
          imageUrl,
          pubDate,
        });
      }
    } else {
      const rssItems = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || [];
      for (const entry of rssItems.slice(0, 20)) {
        const title = stripHtmlTags(extractTagText(entry, 'title'));
        const rawLink = stripHtmlTags(extractTagText(entry, 'link'));
        const rawDesc = extractTagText(entry, 'description') || extractTagText(entry, 'content:encoded');
        const summary = stripHtmlTags(rawDesc).slice(0, 280);
        const pubDate = stripHtmlTags(extractTagText(entry, 'pubDate')) || undefined;
        const guid = stripHtmlTags(extractTagText(entry, 'guid')) || rawLink || title;
        const imageUrl = extractFirstImageUrl(entry, rawDesc);
        if (!title && !summary) continue;
        items.push({
          guid: guid.slice(0, 240),
          title: (title || 'Untitled article').slice(0, 220),
          link: /^https?:\/\//i.test(rawLink) ? rawLink : fallbackUrl,
          summary,
          imageUrl,
          pubDate,
        });
      }
    }

    return { feedTitle: feedTitle.slice(0, 100), items };
  }

  app.post('/api/rss/fetch', async (req, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    const safeUrl = isSafeExternalUrl(rawUrl);
    if (!safeUrl) {
      res.status(400).json({ error: 'Enter a valid public http:// or https:// RSS feed URL.' });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8500);
    try {
      const response = await fetch(safeUrl.toString(), {
        signal: controller.signal,
        redirect: 'follow',
        headers: {
          'User-Agent': 'RelayRSSBot/1.0 (+https://relay.local)',
          Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5',
        },
      });
      if (!response.ok) {
        res.status(502).json({ error: `RSS server returned HTTP ${response.status}.` });
        return;
      }
      const xml = (await response.text()).slice(0, 2 * 1024 * 1024);
      if (!/<(?:rss|feed|rdf:RDF|channel)[\s>]/i.test(xml)) {
        res.status(400).json({ error: 'That URL does not look like a valid RSS or Atom feed.' });
        return;
      }
      const parsed = parseRssOrAtom(xml, safeUrl.toString());
      res.json({
        ok: true,
        feedTitle: parsed.feedTitle,
        feedUrl: safeUrl.toString(),
        items: parsed.items,
      });
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'AbortError'
          ? 'RSS feed timed out. Please try again.'
          : 'Could not reach that RSS feed URL.';
      res.status(502).json({ error: msg });
    } finally {
      clearTimeout(timer);
    }
  });

  function redactSecret(message: string, ...secrets: (string | undefined)[]): string {
    let out = message || 'Bot request failed.';
    for (const s of secrets) {
      if (s && s.length >= 6) {
        out = out.split(s).join('[redacted]');
      }
    }
    return out.slice(0, 320);
  }

  function buildMcpHeaders(apiKey?: string, sessionId?: string): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      'User-Agent': 'RelayMCPBot/1.0',
    };
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }
    if (sessionId) {
      headers['Mcp-Session-Id'] = sessionId;
    }
    return headers;
  }

  async function parseMcpResponse(response: Response): Promise<{ json: any; sessionId?: string }> {
    const sessionId = response.headers.get('mcp-session-id') || undefined;
    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    const raw = (await response.text()).slice(0, 1024 * 1024);
    if (!raw.trim()) return { json: null, sessionId };
    if (contentType.includes('text/event-stream') || /^event:|^data:/m.test(raw)) {
      const dataLines = raw
        .split(/\r?\n/)
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trim())
        .filter(Boolean);
      for (let i = dataLines.length - 1; i >= 0; i--) {
        try {
          const parsed = JSON.parse(dataLines[i]);
          if (parsed && (parsed.result !== undefined || parsed.error !== undefined)) {
            return { json: parsed, sessionId };
          }
        } catch {
          // Continue scanning SSE events
        }
      }
      throw new Error('MCP server returned an unreadable event stream.');
    }
    try {
      return { json: JSON.parse(raw), sessionId };
    } catch {
      throw new Error('MCP server did not return valid JSON-RPC.');
    }
  }

  async function mcpRpcCall(
    endpoint: string,
    method: string,
    params: Record<string, unknown> | undefined,
    id: number | null,
    apiKey?: string,
    sessionId?: string
  ): Promise<{ result: any; sessionId?: string }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const body: Record<string, unknown> = { jsonrpc: '2.0', method };
      if (params !== undefined) body.params = params;
      if (id !== null) body.id = id;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: buildMcpHeaders(apiKey, sessionId),
        body: JSON.stringify(body),
        redirect: 'error',
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`MCP server returned HTTP ${res.status}.`);
      }
      if (id === null) {
        return { result: null, sessionId: res.headers.get('mcp-session-id') || sessionId };
      }
      const parsed = await parseMcpResponse(res);
      if (parsed.json?.error) {
        const msg =
          typeof parsed.json.error?.message === 'string'
            ? parsed.json.error.message
            : 'MCP server returned an error.';
        throw new Error(msg);
      }
      return { result: parsed.json?.result ?? null, sessionId: parsed.sessionId || sessionId };
    } finally {
      clearTimeout(timer);
    }
  }

  async function initMcpAndListTools(endpoint: string, apiKey?: string) {
    let sessionId: string | undefined;
    let serverName: string | undefined;
    try {
      const init = await mcpRpcCall(
        endpoint,
        'initialize',
        {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'RelayChatBot', version: '1.0.0' },
        },
        1,
        apiKey
      );
      sessionId = init.sessionId;
      serverName =
        typeof init.result?.serverInfo?.name === 'string' ? init.result.serverInfo.name : undefined;
      await mcpRpcCall(endpoint, 'notifications/initialized', undefined, null, apiKey, sessionId).catch(
        () => {}
      );
    } catch {
      // Some stateless MCP servers accept direct tools/list without initialize
    }
    const list = await mcpRpcCall(endpoint, 'tools/list', {}, 2, apiKey, sessionId);
    const rawTools = Array.isArray(list.result?.tools) ? list.result.tools : [];
    const tools = rawTools
      .filter((t: any) => t && typeof t.name === 'string')
      .slice(0, 40)
      .map((t: any) => ({
        name: String(t.name).slice(0, 80),
        description: typeof t.description === 'string' ? t.description.slice(0, 320) : '',
        inputSchema: t.inputSchema && typeof t.inputSchema === 'object' ? t.inputSchema : undefined,
      }));
    return { serverName, tools, sessionId };
  }

  function formatMcpToolContent(result: any): string {
    if (!result) return '(Empty response from MCP tool)';
    if (Array.isArray(result.content)) {
      const parts = result.content
        .map((c: any) => {
          if (c?.type === 'text' && typeof c.text === 'string') return c.text;
          if (c?.type === 'resource' && typeof c.resource?.text === 'string') return c.resource.text;
          return JSON.stringify(c);
        })
        .filter(Boolean);
      if (parts.length > 0) return parts.join('\n\n').slice(0, 4000);
    }
    if (typeof result === 'string') return result.slice(0, 4000);
    return JSON.stringify(result, null, 2).slice(0, 4000);
  }

  async function runGeminiChat(input: {
    apiKey: string;
    model?: string;
    systemPrompt?: string;
    messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  }): Promise<{ text: string; model: string }> {
    const model = (input.model || 'gemini-helium').trim() || 'gemini-helium';
    const ai = new GoogleGenAI({
      apiKey: input.apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    const history = input.messages.slice(-16).filter((m) => m.content.trim());
    if (history.length === 0) throw new Error('Message cannot be empty.');
    const interactionInput =
      history.length === 1 && history[0].role === 'user'
        ? history[0].content
        : history.map((m) =>
            m.role === 'assistant'
              ? { type: 'model_output' as const, content: [{ type: 'text' as const, text: m.content }] }
              : { type: 'user_input' as const, content: [{ type: 'text' as const, text: m.content }] }
          );
    const interaction = await ai.interactions.create({
      model,
      input: interactionInput,
      system_instruction: input.systemPrompt || undefined,
      store: false,
    });
    const text = (interaction.output_text || '').trim();
    if (!text) {
      throw new Error('Gemini returned an empty response.');
    }
    return { text: text.slice(0, 4000), model };
  }

  async function runOpenAiChat(input: {
    apiKey: string;
    model?: string;
    endpoint?: string;
    systemPrompt?: string;
    messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  }): Promise<{ text: string; model: string }> {
    const model = (input.model || 'gpt-4o-mini').trim() || 'gpt-4o-mini';
    const baseRaw = (input.endpoint || 'https://api.openai.com/v1').trim().replace(/\/+$/, '');
    const safeBase = isSafeExternalUrl(baseRaw);
    if (!safeBase) {
      throw new Error('Enter a valid public http:// or https:// API base URL.');
    }
    const apiUrl = safeBase.pathname.endsWith('/chat/completions')
      ? safeBase.toString()
      : `${safeBase.toString().replace(/\/+$/, '')}/chat/completions`;

    const history = input.messages.slice(-16).filter((m) => m.content.trim());
    if (history.length === 0) throw new Error('Message cannot be empty.');
    const payloadMessages = [
      ...(input.systemPrompt ? [{ role: 'system', content: input.systemPrompt }] : []),
      ...history.map((m) => ({ role: m.role, content: m.content })),
    ];

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    try {
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${input.apiKey}`,
        },
        body: JSON.stringify({ model, messages: payloadMessages }),
        redirect: 'error',
        signal: controller.signal,
      });
      const data: any = await response.json().catch(() => ({}));
      if (!response.ok) {
        const msg =
          typeof data?.error?.message === 'string'
            ? data.error.message
            : `API returned HTTP ${response.status}.`;
        throw new Error(msg);
      }
      const text = String(data?.choices?.[0]?.message?.content || '').trim();
      if (!text) throw new Error('Model returned an empty response.');
      return { text: text.slice(0, 4000), model: String(data?.model || model) };
    } finally {
      clearTimeout(timer);
    }
  }

  app.post('/api/bot/mcp/tools', async (req, res) => {
    const rawEndpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint.trim() : '';
    const apiKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : undefined;
    const safeUrl = isSafeExternalUrl(rawEndpoint);
    if (!safeUrl) {
      res.status(400).json({ error: 'Enter a valid public http:// or https:// MCP server URL.' });
      return;
    }
    try {
      const { serverName, tools } = await initMcpAndListTools(safeUrl.toString(), apiKey);
      res.json({ ok: true, serverName, tools });
    } catch (err) {
      const rawMsg =
        err instanceof Error
          ? err.name === 'AbortError'
            ? 'MCP server timed out.'
            : err.message
          : 'Could not connect to MCP server.';
      res.status(502).json({ error: redactSecret(rawMsg, apiKey) });
    }
  });

  app.post('/api/bot/chat', async (req, res) => {
    const provider = req.body?.provider;
    const apiKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
    const model = typeof req.body?.model === 'string' ? req.body.model.trim() : undefined;
    const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint.trim() : undefined;
    const systemPrompt =
      typeof req.body?.systemPrompt === 'string' ? req.body.systemPrompt.trim().slice(0, 1200) : undefined;
    const rawMessages: unknown[] = Array.isArray(req.body?.messages) ? req.body.messages : [];
    const messages = rawMessages
      .filter(
        (m: any) =>
          m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string'
      )
      .map((m: any) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content.slice(0, 4000),
      }))
      .slice(-20);

    const mcpRouterProvider =
      req.body?.mcpRouterProvider === 'openai'
        ? 'openai'
        : req.body?.mcpRouterProvider === 'gemini'
          ? 'gemini'
          : undefined;
    const mcpRouterApiKey =
      typeof req.body?.mcpRouterApiKey === 'string' ? req.body.mcpRouterApiKey.trim() : '';
    const mcpRouterModel =
      typeof req.body?.mcpRouterModel === 'string' ? req.body.mcpRouterModel.trim() : undefined;

    try {
      if (provider === 'gemini') {
        if (!apiKey) {
          res.status(400).json({ error: 'Add your Gemini API key to talk to this bot.' });
          return;
        }
        const out = await runGeminiChat({ apiKey, model, systemPrompt, messages });
        res.json({ ok: true, text: out.text, model: out.model });
        return;
      }

      if (provider === 'openai') {
        if (!apiKey) {
          res.status(400).json({ error: 'Add your OpenAI / ChatGPT API key to talk to this bot.' });
          return;
        }
        const out = await runOpenAiChat({ apiKey, model, endpoint, systemPrompt, messages });
        res.json({ ok: true, text: out.text, model: out.model });
        return;
      }

      if (provider === 'mcp') {
        const safeUrl = endpoint ? isSafeExternalUrl(endpoint) : null;
        if (!safeUrl) {
          res.status(400).json({ error: 'Enter a valid public http:// or https:// MCP server URL.' });
          return;
        }
        const mcpUrl = safeUrl.toString();
        const explicitTool =
          req.body?.toolCall && typeof req.body.toolCall.name === 'string'
            ? {
                name: req.body.toolCall.name.trim(),
                arguments:
                  req.body.toolCall.arguments && typeof req.body.toolCall.arguments === 'object'
                    ? req.body.toolCall.arguments
                    : {},
              }
            : null;

        if (explicitTool) {
          const { sessionId } = await initMcpAndListTools(mcpUrl, apiKey || undefined);
          const called = await mcpRpcCall(
            mcpUrl,
            'tools/call',
            { name: explicitTool.name, arguments: explicitTool.arguments },
            3,
            apiKey || undefined,
            sessionId
          );
          res.json({
            ok: true,
            text: formatMcpToolContent(called.result),
            toolName: explicitTool.name,
          });
          return;
        }

        const { serverName, tools, sessionId } = await initMcpAndListTools(
          mcpUrl,
          apiKey || undefined
        );
        const latestUserText =
          [...messages].reverse().find((m) => m.role === 'user')?.content?.trim() || '';

        if (tools.length === 0) {
          res.json({
            ok: true,
            text: `Connected to ${serverName || safeUrl.hostname}, but this MCP server exposed no tools.`,
            tools: [],
          });
          return;
        }

        // If user also configured a Gemini or OpenAI router key, let the model pick and run a tool
        if (mcpRouterProvider && mcpRouterApiKey) {
          const toolCatalog = tools
            .map(
              (t: { name: string; description: string; inputSchema?: Record<string, unknown> }) =>
                `- ${t.name}: ${t.description || 'No description'} | schema: ${JSON.stringify(
                  t.inputSchema || {}
                ).slice(0, 320)}`
            )
            .join('\n');
          const routerSystem =
            `You are an MCP tool router. Available tools:\n${toolCatalog}\n\n` +
            `Return ONLY valid JSON with no markdown: either {"action":"call","tool":"<exact_tool_name>","arguments":{...}} ` +
            `or {"action":"reply","text":"<direct answer if no tool is needed>"}.`;
          const routerInput = [
            { role: 'user' as const, content: latestUserText || 'List what you can help with.' },
          ];
          const decisionRaw =
            mcpRouterProvider === 'openai'
              ? (
                  await runOpenAiChat({
                    apiKey: mcpRouterApiKey,
                    model: mcpRouterModel || 'gpt-4o-mini',
                    systemPrompt: routerSystem,
                    messages: routerInput,
                  })
                ).text
              : (
                  await runGeminiChat({
                    apiKey: mcpRouterApiKey,
                    model: mcpRouterModel || 'gemini-helium',
                    systemPrompt: routerSystem,
                    messages: routerInput,
                  })
                ).text;

          const cleanedJson = decisionRaw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
          let decision: any = null;
          try {
            decision = JSON.parse(cleanedJson);
          } catch {
            decision = null;
          }

          if (decision?.action === 'call' && typeof decision.tool === 'string') {
            const matched = tools.find((t: { name: string }) => t.name === decision.tool);
            if (matched) {
              const called = await mcpRpcCall(
                mcpUrl,
                'tools/call',
                {
                  name: matched.name,
                  arguments:
                    decision.arguments && typeof decision.arguments === 'object'
                      ? decision.arguments
                      : {},
                },
                3,
                apiKey || undefined,
                sessionId
              );
              const toolOutput = formatMcpToolContent(called.result);
              const summaryPrompt = `Tool "${matched.name}" returned:\n${toolOutput}\n\nAnswer the user concisely based on this output.`;
              const summarized =
                mcpRouterProvider === 'openai'
                  ? await runOpenAiChat({
                      apiKey: mcpRouterApiKey,
                      model: mcpRouterModel || 'gpt-4o-mini',
                      systemPrompt,
                      messages: [
                        { role: 'user', content: latestUserText },
                        { role: 'assistant', content: `Called tool ${matched.name}` },
                        { role: 'user', content: summaryPrompt },
                      ],
                    })
                  : await runGeminiChat({
                      apiKey: mcpRouterApiKey,
                      model: mcpRouterModel || 'gemini-helium',
                      systemPrompt,
                      messages: [
                        { role: 'user', content: latestUserText },
                        { role: 'assistant', content: `Called tool ${matched.name}` },
                        { role: 'user', content: summaryPrompt },
                      ],
                    });
              res.json({
                ok: true,
                text: summarized.text,
                model: summarized.model,
                toolName: matched.name,
                tools,
              });
              return;
            }
          }
          if (decision?.action === 'reply' && typeof decision.text === 'string') {
            res.json({ ok: true, text: decision.text.slice(0, 4000), tools });
            return;
          }
        }

        // Direct fallback when no router model key is attached: match common chat/query tool
        const chatTool = tools.find((t: { name: string }) =>
          /^(chat|ask|query|prompt|message|search|answer)$/i.test(t.name)
        );
        if (chatTool && latestUserText && !/^\/tools\b/i.test(latestUserText)) {
          const props = (chatTool.inputSchema as any)?.properties || {};
          const firstKey =
            Object.keys(props).find((k) =>
              /^(query|message|prompt|question|text|input|q)$/i.test(k)
            ) || Object.keys(props)[0];
          const args = firstKey ? { [firstKey]: latestUserText } : {};
          const called = await mcpRpcCall(
            mcpUrl,
            'tools/call',
            { name: chatTool.name, arguments: args },
            3,
            apiKey || undefined,
            sessionId
          );
          res.json({
            ok: true,
            text: formatMcpToolContent(called.result),
            toolName: chatTool.name,
            tools,
          });
          return;
        }

        const listText = [
          `Connected to ${serverName || safeUrl.hostname} (${tools.length} ${tools.length === 1 ? 'tool' : 'tools'}):`,
          ...tools.map((t: { name: string; description: string }) => `• ${t.name}${t.description ? ` — ${t.description}` : ''}`),
          '',
          'Tip: Tap a tool below the composer or type /call <tool> {"key":"value"} to run it.',
        ].join('\n');
        res.json({ ok: true, text: listText, tools });
        return;
      }

      res.status(400).json({ error: 'Unsupported bot provider.' });
    } catch (err) {
      const rawMsg =
        err instanceof Error
          ? err.name === 'AbortError'
            ? 'Bot request timed out. Please try again.'
            : err.message
          : 'Bot request failed.';
      res.status(502).json({ error: redactSecret(rawMsg, apiKey, mcpRouterApiKey) });
    }
  });

  app.post('/api/uploads', (req, res) => {
    const { name, mimeType, dataBase64, duration } = req.body ?? {};
    const cleanMime = typeof mimeType === 'string' ? mimeType.split(';')[0].trim().toLowerCase() : '';
    if (!cleanMime || !isAllowedMime(cleanMime)) {
      res.status(400).json({ error: 'Unsupported file type.' });
      return;
    }
    if (typeof dataBase64 !== 'string' || !dataBase64.length) {
      res.status(400).json({ error: 'Missing file content.' });
      return;
    }
    const base64Payload = dataBase64.includes(',') ? dataBase64.split(',')[1] : dataBase64;
    const buffer = Buffer.from(base64Payload, 'base64');
    if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
      res.status(413).json({ error: 'File must be smaller than 10 MB.' });
      return;
    }

    const ext = MIME_EXT_MAP[cleanMime] || 'bin';
    const fileId = crypto.randomUUID();
    const safeFilename = `${fileId}.${ext}`;
    const destPath = path.join(UPLOADS_DIR, safeFilename);
    fs.writeFileSync(destPath, buffer);

    const safeOriginalName = sanitizeText(name, 140).replace(/[^\w.\- ]+/g, '_') || `file.${ext}`;
    res.json({
      id: fileId,
      name: safeOriginalName,
      mimeType: cleanMime,
      size: buffer.length,
      url: `/api/uploads/${safeFilename}`,
      duration: typeof duration === 'number' && Number.isFinite(duration) ? duration : undefined,
    });
  });

  app.get('/api/uploads/:filename', (req, res) => {
    const raw = req.params.filename;
    if (!/^[0-9a-f-]{36}\.[a-z0-9]{1,6}$/i.test(raw)) {
      res.status(400).end();
      return;
    }
    const resolved = path.join(UPLOADS_DIR, path.basename(raw));
    if (!resolved.startsWith(UPLOADS_DIR) || !fs.existsSync(resolved)) {
      res.status(404).end();
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(resolved);
  });

  // ─── HTTP Call Signaling Fallback & ICE Config ───
  interface HttpCallSignalEntry {
    seq: number;
    toUserId: string;
    message: { type: string; payload: Record<string, any> };
    createdAt: number;
  }
  let httpSignalSeq = 0;
  const httpCallSignals: HttpCallSignalEntry[] = [];
  const HTTP_SIGNAL_TTL_MS = 60_000;

  function enqueueHttpCallSignal(toUserId: string, type: string, payload: Record<string, any>) {
    const now = Date.now();
    while (httpCallSignals.length > 0 && now - httpCallSignals[0].createdAt > HTTP_SIGNAL_TTL_MS) {
      httpCallSignals.shift();
    }
    if (httpCallSignals.length > 500) {
      httpCallSignals.splice(0, httpCallSignals.length - 400);
    }
    httpSignalSeq += 1;
    httpCallSignals.push({
      seq: httpSignalSeq,
      toUserId,
      message: { type, payload },
      createdAt: now,
    });
  }

  app.get('/api/calls/ice-servers', (_req, res) => {
    const iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }> = [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' },
    ];
    const turnUrl = String(process.env.TURN_URL || process.env.VITE_TURN_URL || '').trim();
    if (turnUrl) {
      const urls = turnUrl
        .split(',')
        .map((u) => u.trim())
        .filter(Boolean);
      if (urls.length > 0) {
        const entry: { urls: string[]; username?: string; credential?: string } = { urls };
        const username = String(process.env.TURN_USERNAME || process.env.VITE_TURN_USERNAME || '').trim();
        const credential = String(process.env.TURN_CREDENTIAL || process.env.VITE_TURN_CREDENTIAL || '').trim();
        if (username) entry.username = username;
        if (credential) entry.credential = credential;
        iceServers.push(entry);
      }
    }
    res.json({ iceServers });
  });

  app.post('/api/calls/signal', (req, res) => {
    const body = req.body ?? {};
    const fromUserId = sanitizeText(body.fromUserId, 120);
    const type = sanitizeText(body.type, 60);
    const payload = body.payload && typeof body.payload === 'object' ? (body.payload as Record<string, any>) : {};
    if (!fromUserId || !type.startsWith('call:')) {
      res.status(400).json({ error: 'Invalid call signal.' });
      return;
    }
    const callId = sanitizeText(payload.callId, 100);
    const toUserId = sanitizeText(body.toUserId || payload.toUserId, 120);
    const targetIds: string[] = Array.isArray(body.targetUserIds || payload.targetUserIds)
      ? Array.from(
          new Set(
            (body.targetUserIds || payload.targetUserIds)
              .map((v: unknown) => sanitizeText(v, 120))
              .filter((v: string) => v && v !== fromUserId)
          )
        )
      : toUserId && toUserId !== fromUserId
        ? [toUserId]
        : [];

    if (!callId || targetIds.length === 0) {
      res.json({ ok: true, delivered: 0 });
      return;
    }

    let outType = type;
    let outPayload: Record<string, any> = { ...payload, callId };
    if (type === 'call:invite') {
      outType = 'call:incoming';
      outPayload = {
        callId,
        conversationId: sanitizeText(payload.conversationId, 120),
        callType: payload.callType === 'video' ? 'video' : 'audio',
        callerId: fromUserId,
        callerName: sanitizeText(payload.callerName, 80) || 'Caller',
        callerAvatarUrl: sanitizeText(payload.callerAvatarUrl, 500),
        conversationTitle: sanitizeText(payload.conversationTitle, 120) || 'Call',
        isGroup: Boolean(payload.isGroup),
        participantIds: [fromUserId, ...targetIds],
        createdAt: new Date().toISOString(),
      };
    } else if (type === 'call:accept') {
      outType = 'call:accepted';
      outPayload = {
        callId,
        userId: fromUserId,
        userName: sanitizeText(payload.userName, 80) || 'Participant',
        userAvatarUrl: sanitizeText(payload.userAvatarUrl, 500),
        activeUserIds: [fromUserId, ...targetIds],
        existingPeerIds: targetIds,
        connectedAt: new Date().toISOString(),
      };
    } else if (type === 'call:reject') {
      outType = 'call:rejected';
      outPayload = {
        callId,
        userId: fromUserId,
        userName: sanitizeText(payload.userName, 80) || 'Participant',
        reason: payload.reason === 'busy' ? 'busy' : 'declined',
      };
    } else if (type === 'call:hangup') {
      outType = 'call:ended';
      outPayload = {
        callId,
        endedBy: fromUserId,
        reason:
          payload.reason === 'missed' || payload.reason === 'canceled' || payload.reason === 'declined'
            ? payload.reason
            : 'ended',
        durationSeconds: 0,
      };
    } else if (type === 'call:ringing' || type === 'call:media-state') {
      outPayload = { ...outPayload, userId: fromUserId };
    } else if (type === 'call:offer' || type === 'call:answer' || type === 'call:ice-candidate') {
      outPayload = { ...outPayload, fromUserId };
    }

    for (const uid of targetIds) {
      enqueueHttpCallSignal(uid, outType, outPayload);
    }
    broadcastCallSignal(targetIds, { type: outType, payload: outPayload });
    res.json({ ok: true, delivered: targetIds.length });
  });

  app.get('/api/calls/signals', (req, res) => {
    const userId = sanitizeText(String(req.query.userId || ''), 120);
    const sinceRaw = Number(req.query.since || 0);
    const since = Number.isFinite(sinceRaw) && sinceRaw >= 0 ? sinceRaw : 0;
    if (!userId) {
      res.status(400).json({ error: 'Missing userId.' });
      return;
    }
    const now = Date.now();
    while (httpCallSignals.length > 0 && now - httpCallSignals[0].createdAt > HTTP_SIGNAL_TTL_MS) {
      httpCallSignals.shift();
    }
    const matched = httpCallSignals.filter((entry) => entry.toUserId === userId && entry.seq > since);
    res.json({
      cursor: httpSignalSeq,
      signals: matched.map((entry) => entry.message),
    });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  function dispatchScheduledMessage(item: StoredScheduledMessage): StoredMessage | null {
    const conv = store.conversations.find((c) => c.id === item.conversationId);
    if (!conv || !conv.participantIds.includes(item.senderId)) return null;
    if (store.messages.some((m) => m.id === item.id)) {
      return store.messages.find((m) => m.id === item.id) || null;
    }
    const now = new Date().toISOString();
    const othersOnline = conv.participantIds.some((pid) => pid !== item.senderId && isUserOnline(pid));
    const attachment: StoredAttachment | undefined = item.poll
      ? {
          id: crypto.randomUUID().slice(0, 16),
          name: item.poll.question.slice(0, 120),
          mimeType: 'application/json',
          size: 0,
          url: '',
          poll: item.poll,
        }
      : undefined;
    const message: StoredMessage = {
      id: item.id,
      conversationId: conv.id,
      senderId: item.senderId,
      senderName: item.senderName,
      text: item.poll ? item.poll.question : item.text,
      type: 'text',
      attachment,
      reactions: {},
      readBy: [item.senderId],
      starredBy: [],
      edited: false,
      deleted: false,
      deleteAfterViewing: item.poll ? false : item.deleteAfterViewing !== false,
      expiredBy: [],
      createdAt: now,
    };
    store.messages.push(message);
    conv.lastMessageText = computeMessagePreview(message);
    conv.lastMessageSenderId = item.senderId;
    conv.lastMessageAt = now;
    conv.lastMessageStatus = othersOnline ? 'delivered' : 'sent';
    broadcastToParticipants(conv.participantIds, {
      type: 'message:created',
      payload: message,
    });
    broadcastToParticipants(conv.participantIds, {
      type: 'conversation:upserted',
      payload: conv,
    });
    broadcastToParticipants([item.senderId], {
      type: 'scheduled:deleted',
      payload: { scheduledId: item.id },
    });
    sendPushForMessage(conv, message);
    return message;
  }

  const schedulerTimer = setInterval(() => {
    if (store.scheduledMessages.length === 0) return;
    const nowMs = Date.now();
    const due = store.scheduledMessages.filter((sm) => new Date(sm.sendAt).getTime() <= nowMs);
    if (due.length === 0) return;
    const dueIds = new Set(due.map((sm) => sm.id));
    store.scheduledMessages = store.scheduledMessages.filter((sm) => !dueIds.has(sm.id));
    for (const item of due) {
      dispatchScheduledMessage(item);
    }
    scheduleSave();
  }, 2000);
  schedulerTimer.unref?.();

  wss.on('connection', (ws) => {
    ws.on('message', (raw) => {
      let msg: { type: string; requestId?: string; payload?: Record<string, any> };
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }

      const payload = msg.payload || {};
      const reply = (type: string, data: unknown) =>
        sendJson(ws, { type, requestId: msg.requestId, payload: data });

      if (msg.type === 'ping') {
        sendJson(ws, { type: 'pong' });
        return;
      }

      // ─── WebRTC Call Signaling (works in both Local WS and Appwrite Cloud modes) ───
      if (msg.type === 'call:register') {
        const uid = sanitizeText(payload.userId, 120);
        if (!uid) {
          reply('error', { message: 'Missing userId for call signaling.' });
          return;
        }
        const prev = socketSignalUsers.get(ws);
        if (prev && prev !== uid) {
          const oldSet = signalSockets.get(prev);
          oldSet?.delete(ws);
          if (oldSet && oldSet.size === 0) signalSockets.delete(prev);
        }
        socketSignalUsers.set(ws, uid);
        let set = signalSockets.get(uid);
        if (!set) {
          set = new Set();
          signalSockets.set(uid, set);
        }
        set.add(ws);
        reply('call:registered', { ok: true, userId: uid });

        // Replay any still-ringing incoming calls (e.g. callee woke app from a push notification)
        const now = Date.now();
        for (const session of activeCalls.values()) {
          if (session.status !== 'ringing') continue;
          if (session.callerId === uid) continue;
          if (!session.participantIds.includes(uid)) continue;
          if (session.acceptedIds.has(uid) || session.rejectedIds.has(uid)) continue;
          if (now - new Date(session.createdAt).getTime() >= RING_SESSION_TTL_MS) continue;
          sendJson(ws, {
            type: 'call:incoming',
            payload: {
              callId: session.callId,
              conversationId: session.conversationId,
              callType: session.callType,
              callerId: session.callerId,
              callerName: session.callerName,
              callerAvatarUrl: session.callerAvatarUrl,
              conversationTitle: session.conversationTitle,
              isGroup: session.isGroup,
              participantIds: session.participantIds,
              createdAt: session.createdAt,
              replayed: true,
            },
          });
        }
        return;
      }

      if (msg.type.startsWith('call:')) {
        const actorId = getSignalUserId(ws);
        if (!actorId) {
          reply('error', { message: 'Call signaling requires registration.' });
          return;
        }

        if (msg.type === 'call:invite') {
          const callId = sanitizeText(payload.callId, 100);
          const conversationId = sanitizeText(payload.conversationId, 120);
          const callType: 'audio' | 'video' = payload.callType === 'video' ? 'video' : 'audio';
          const callerName = sanitizeText(payload.callerName, 80) || 'Caller';
          const callerAvatarUrl = sanitizeText(payload.callerAvatarUrl, 500);
          const conversationTitle = sanitizeText(payload.conversationTitle, 120) || callerName;
          const isGroup = Boolean(payload.isGroup);
          const targetIds: string[] = Array.isArray(payload.targetUserIds)
            ? Array.from(
                new Set(
                  payload.targetUserIds
                    .map((v: unknown) => sanitizeText(v, 120))
                    .filter((v: string) => v && v !== actorId)
                )
              )
            : [];

          if (!callId || !conversationId || targetIds.length === 0) {
            reply('error', { message: 'Invalid call invite payload.' });
            return;
          }

          let session = activeCalls.get(callId);
          if (!session) {
            session = {
              callId,
              conversationId,
              callType,
              callerId: actorId,
              callerName,
              callerAvatarUrl,
              conversationTitle,
              isGroup,
              participantIds: [actorId, ...targetIds],
              acceptedIds: new Set([actorId]),
              rejectedIds: new Set(),
              status: 'ringing',
              createdAt: new Date().toISOString(),
            };
            activeCalls.set(callId, session);
          }

          const onlineTargets = targetIds.filter((uid) => isCallReachable(uid));
          const pushCapableTargets = targetIds.filter((uid) => hasPushSubscription(uid));
          broadcastCallSignal(
            targetIds,
            {
              type: 'call:incoming',
              payload: {
                callId: session.callId,
                conversationId: session.conversationId,
                callType: session.callType,
                callerId: session.callerId,
                callerName: session.callerName,
                callerAvatarUrl: session.callerAvatarUrl,
                conversationTitle: session.conversationTitle,
                isGroup: session.isGroup,
                participantIds: session.participantIds,
                createdAt: session.createdAt,
              },
            },
            ws
          );
          // Immediately send reply so caller sees live ringing/online state,
          // then fire high-urgency Web Push alerts to ALL target devices (background/locked/offline)
          reply('call:invited', {
            ok: true,
            callId: session.callId,
            onlineTargets,
            pushCapableTargets,
            pushPending: pushCapableTargets.length > 0,
          });

          sendIncomingCallPush(targetIds, session)
            .then(({ pushSentCount, pushTargets }) => {
              broadcastCallSignal([actorId], {
                type: 'call:alert-status',
                payload: {
                  callId: session.callId,
                  onlineTargets,
                  pushSentCount,
                  pushTargets,
                },
              });
            })
            .catch(() => {});
          return;
        }

        if (msg.type === 'call:ringing') {
          const callId = sanitizeText(payload.callId, 100);
          const session = activeCalls.get(callId);
          if (!session || !session.participantIds.includes(actorId)) return;
          broadcastCallSignal([session.callerId], {
            type: 'call:ringing',
            payload: {
              callId: session.callId,
              userId: actorId,
              userName: sanitizeText(payload.userName, 80) || 'Participant',
            },
          });
          return;
        }

        if (msg.type === 'call:accept') {
          const callId = sanitizeText(payload.callId, 100);
          const session = activeCalls.get(callId);
          if (!session || !session.participantIds.includes(actorId)) {
            if (recentlyEndedCalls.has(callId)) {
              reply('call:ended', { callId, reason: 'ended', durationSeconds: 0 });
            }
            return;
          }
          const userName = sanitizeText(payload.userName, 80) || 'Participant';
          const userAvatarUrl = sanitizeText(payload.userAvatarUrl, 500);
          const existingPeerIds = Array.from(session.acceptedIds).filter((id) => id !== actorId);
          session.acceptedIds.add(actorId);
          session.rejectedIds.delete(actorId);
          if (!session.connectedAt && session.acceptedIds.size >= 2) {
            session.connectedAt = new Date().toISOString();
            session.status = 'active';
          }
          broadcastCallSignal(session.participantIds, {
            type: 'call:accepted',
            payload: {
              callId: session.callId,
              userId: actorId,
              userName,
              userAvatarUrl,
              activeUserIds: Array.from(session.acceptedIds),
              existingPeerIds,
              connectedAt: session.connectedAt,
            },
          });
          // Dismiss incoming ringing notification on other devices for the accepting user
          sendWebPushToUser(actorId, {
            kind: 'call_ended',
            title: 'Call answered',
            body: 'Call answered on another device',
            conversationId: session.conversationId,
            callId: session.callId,
            callType: session.callType,
            tag: `gvone_call_${session.callId}`,
            ttl: 30,
          }).catch(() => {});
          return;
        }

        if (msg.type === 'call:reject') {
          const callId = sanitizeText(payload.callId, 100);
          const reason = payload.reason === 'busy' ? 'busy' : 'declined';
          const session = activeCalls.get(callId);
          if (!session || !session.participantIds.includes(actorId)) return;
          session.rejectedIds.add(actorId);
          session.acceptedIds.delete(actorId);
          const userName = sanitizeText(payload.userName, 80) || 'Participant';
          broadcastCallSignal(session.participantIds, {
            type: 'call:rejected',
            payload: { callId: session.callId, userId: actorId, userName, reason },
          });
          const remainingInvitees = session.participantIds.filter(
            (id) => id !== session.callerId && !session.rejectedIds.has(id)
          );
          sendWebPushToUser(actorId, {
            kind: 'call_ended',
            title: 'Call declined',
            body: 'Call declined',
            conversationId: session.conversationId,
            callId: session.callId,
            callType: session.callType,
            tag: `gvone_call_${session.callId}`,
            ttl: 30,
          }).catch(() => {});
          if (!session.isGroup || remainingInvitees.length === 0) {
            const durationSeconds = computeCallDurationSeconds(session);
            activeCalls.delete(callId);
            recentlyEndedCalls.set(callId, Date.now());
            broadcastCallSignal(session.participantIds, {
              type: 'call:ended',
              payload: {
                callId: session.callId,
                endedBy: actorId,
                reason,
                durationSeconds,
              },
            });
            sendCallEndedPush(remainingInvitees, session, 'ended');
          }
          return;
        }

        if (msg.type === 'call:offer' || msg.type === 'call:answer' || msg.type === 'call:ice-candidate') {
          const callId = sanitizeText(payload.callId, 100);
          const toUserId = sanitizeText(payload.toUserId, 120);
          if (!callId || !toUserId || toUserId === actorId) return;
          const session = activeCalls.get(callId);
          if (session) {
            if (!session.participantIds.includes(actorId) || !session.participantIds.includes(toUserId)) {
              return;
            }
          } else if (recentlyEndedCalls.has(callId)) {
            return;
          }
          broadcastCallSignal([toUserId], {
            type: msg.type,
            payload: {
              callId: session ? session.callId : callId,
              fromUserId: actorId,
              sdp: payload.sdp,
              candidate: payload.candidate,
            },
          });
          return;
        }

        if (msg.type === 'call:media-state') {
          const callId = sanitizeText(payload.callId, 100);
          const session = activeCalls.get(callId);
          if (!session || !session.participantIds.includes(actorId)) return;
          broadcastCallSignal(
            session.participantIds.filter((id) => id !== actorId),
            {
              type: 'call:media-state',
              payload: {
                callId: session.callId,
                userId: actorId,
                audioMuted: Boolean(payload.audioMuted),
                videoEnabled: Boolean(payload.videoEnabled),
                screenSharing: Boolean(payload.screenSharing),
              },
            }
          );
          return;
        }

        if (msg.type === 'call:hangup') {
          const callId = sanitizeText(payload.callId, 100);
          const reason =
            payload.reason === 'missed' || payload.reason === 'canceled' || payload.reason === 'declined'
              ? payload.reason
              : 'ended';
          const session = activeCalls.get(callId);
          if (!session || !session.participantIds.includes(actorId)) return;
          session.acceptedIds.delete(actorId);
          const durationSeconds = computeCallDurationSeconds(session);
          const pendingInvitees = session.participantIds.filter(
            (id) => id !== session.callerId && !session.acceptedIds.has(id) && !session.rejectedIds.has(id)
          );
          const shouldEndAll =
            !session.isGroup ||
            (session.status === 'ringing' && actorId === session.callerId) ||
            session.acceptedIds.size < 2;
          if (shouldEndAll) {
            const hadNeverConnected = !session.connectedAt;
            activeCalls.delete(callId);
            recentlyEndedCalls.set(callId, Date.now());
            broadcastCallSignal(session.participantIds, {
              type: 'call:ended',
              payload: {
                callId: session.callId,
                endedBy: actorId,
                reason,
                durationSeconds,
              },
            });
            if (hadNeverConnected && (reason === 'missed' || reason === 'canceled')) {
              sendCallEndedPush(pendingInvitees, session, reason);
            } else {
              sendCallEndedPush(pendingInvitees, session, 'ended');
            }
          } else {
            broadcastCallSignal(session.participantIds, {
              type: 'call:peer-left',
              payload: {
                callId: session.callId,
                userId: actorId,
                activeUserIds: Array.from(session.acceptedIds),
              },
            });
          }
          return;
        }
        return;
      }

      if (msg.type === 'auth:phone' || msg.type === 'auth:register' || msg.type === 'auth:login') {
        const rawPhone = sanitizeText(payload.phone, 32).replace(/[^\d+]/g, '');
        const email = sanitizeText(payload.email, 180).toLowerCase();
        const name = sanitizeText(payload.name, 80);

        let user: StoredUser | undefined;
        if (msg.type === 'auth:phone') {
          if (!/^\+[1-9]\d{6,14}$/.test(rawPhone)) {
            reply('error', { message: 'Enter a valid mobile number with country code (e.g. +919876543210).' });
            return;
          }
          user = store.users.find((u) => u.phone === rawPhone);
          if (!user) {
            user = {
              id: crypto.randomUUID(),
              name: name || rawPhone,
              email: '',
              phone: rawPhone,
              about: 'Available on Relay',
              avatarUrl: '',
              lastSeen: new Date().toISOString(),
              createdAt: new Date().toISOString(),
            };
            store.users.push(user);
            scheduleSave();
          } else if (name && name !== user.name) {
            user.name = name;
            scheduleSave();
          }
        } else {
          if (!email || !email.includes('@')) {
            reply('error', { message: 'Please enter a valid email address.' });
            return;
          }
          user = store.users.find((u) => u.email && u.email.toLowerCase() === email);
          if (!user) {
            if (msg.type === 'auth:login' && !name) {
              reply('error', { message: 'Account not found. Switch to Create Account.' });
              return;
            }
            user = {
              id: crypto.randomUUID(),
              name: name || email.split('@')[0],
              email,
              phone: '',
              about: 'Available on Relay',
              avatarUrl: '',
              lastSeen: new Date().toISOString(),
              createdAt: new Date().toISOString(),
            };
            store.users.push(user);
            scheduleSave();
          } else if (name && msg.type === 'auth:register') {
            user.name = name;
            scheduleSave();
          }
        }

        // Remove previous mapping if socket re-authed
        const prevUid = socketUsers.get(ws);
        if (prevUid && prevUid !== user.id) {
          userSockets.get(prevUid)?.delete(ws);
        }
        socketUsers.set(ws, user.id);
        let set = userSockets.get(user.id);
        if (!set) {
          set = new Set();
          userSockets.set(user.id, set);
        }
        set.add(ws);
        user.lastSeen = new Date().toISOString();

        const userConversations = store.conversations
          .filter((c) => c.participantIds.includes(user!.id))
          .sort((a, b) => (b.lastMessageAt || b.createdAt).localeCompare(a.lastMessageAt || a.createdAt));

        const conversationIds = new Set(userConversations.map((c) => c.id));
        const userMessages = store.messages.filter((m) => conversationIds.has(m.conversationId));

        const userScheduled = store.scheduledMessages
          .filter((sm) => sm.senderId === user!.id)
          .sort((a, b) => a.sendAt.localeCompare(b.sendAt));

        reply('auth:ready', {
          user: publicUser(user),
          profiles: store.users.map(publicUser),
          conversations: userConversations,
          messages: userMessages,
          scheduledMessages: userScheduled,
        });

        broadcastAll({
          type: 'profile:updated',
          payload: publicUser(user),
        });
        return;
      }

      const currentUserId = socketUsers.get(ws);
      if (!currentUserId) {
        reply('error', { message: 'Sign in required.' });
        return;
      }
      const currentUser = store.users.find((u) => u.id === currentUserId);
      if (!currentUser) {
        reply('error', { message: 'Session user not found.' });
        return;
      }

      if (msg.type === 'profile:update') {
        const nextName = sanitizeText(payload.name, 80);
        const nextAbout = sanitizeText(payload.about, 200);
        if (nextName) currentUser.name = nextName;
        if (typeof payload.about === 'string') currentUser.about = nextAbout || 'Available on Relay';
        currentUser.lastSeen = new Date().toISOString();
        scheduleSave();
        const pub = publicUser(currentUser);
        reply('profile:updated', pub);
        broadcastAll({ type: 'profile:updated', payload: pub });
        return;
      }

      if (msg.type === 'conversation:direct') {
        const targetId = sanitizeText(payload.targetUserId, 80);
        const targetUser = store.users.find((u) => u.id === targetId);
        if (!targetUser) {
          reply('error', { message: 'User not found.' });
          return;
        }
        const pair = [currentUser.id, targetUser.id].sort();
        const directKey = pair.join(':');
        let conv = store.conversations.find((c) => c.type === 'direct' && c.directKey === directKey);
        if (!conv) {
          conv = {
            id: crypto.randomUUID(),
            type: 'direct',
            title: '',
            description: '',
            avatarUrl: '',
            participantIds: pair,
            directKey,
            createdBy: currentUser.id,
            lastMessageText: '',
            lastMessageSenderId: '',
            lastMessageAt: new Date().toISOString(),
            lastMessageStatus: 'sent',
            pinnedBy: [],
            mutedBy: [],
            archivedBy: [],
            createdAt: new Date().toISOString(),
          };
          store.conversations.push(conv);
          scheduleSave();
        }
        reply('conversation:upserted', conv);
        broadcastToParticipants(conv.participantIds, {
          type: 'conversation:upserted',
          payload: conv,
        });
        return;
      }

      if (msg.type === 'conversation:group') {
        const title = sanitizeText(payload.title, 100);
        const description = sanitizeText(payload.description, 260);
        const participantIdsRaw: unknown[] = Array.isArray(payload.participantIds) ? payload.participantIds : [];
        const validSet = new Set<string>([currentUser.id]);
        for (const id of participantIdsRaw) {
          if (typeof id === 'string' && store.users.some((u) => u.id === id)) {
            validSet.add(id);
          }
        }
        if (!title) {
          reply('error', { message: 'Group name is required.' });
          return;
        }
        const conv: StoredConversation = {
          id: crypto.randomUUID(),
          type: 'group',
          title,
          description,
          avatarUrl: '',
          participantIds: Array.from(validSet),
          directKey: '',
          createdBy: currentUser.id,
          lastMessageText: `${currentUser.name} created group "${title}"`,
          lastMessageSenderId: currentUser.id,
          lastMessageAt: new Date().toISOString(),
          lastMessageStatus: 'sent',
          pinnedBy: [],
          mutedBy: [],
          archivedBy: [],
          createdAt: new Date().toISOString(),
        };
        store.conversations.push(conv);
        scheduleSave();
        reply('conversation:upserted', conv);
        broadcastToParticipants(conv.participantIds, {
          type: 'conversation:upserted',
          payload: conv,
        });
        return;
      }

      if (msg.type === 'conversation:thread') {
        const parentId = sanitizeText(payload.parentConversationId, 100);
        const title = sanitizeText(payload.title, 100);
        const starterMessage = sanitizeText(payload.starterMessage, 2000);
        const parent = store.conversations.find((c) => c.id === parentId);
        if (!parent || !parent.participantIds.includes(currentUser.id)) {
          reply('error', { message: 'Parent chat not found.' });
          return;
        }
        if (!title) {
          reply('error', { message: 'Thread name is required.' });
          return;
        }
        const now = new Date().toISOString();
        const conv: StoredConversation = {
          id: crypto.randomUUID(),
          type: 'group',
          title,
          description: starterMessage.slice(0, 260),
          avatarUrl: '',
          participantIds: Array.from(new Set([currentUser.id, ...parent.participantIds])),
          directKey: `thread:${parent.id}`,
          createdBy: currentUser.id,
          lastMessageText: starterMessage || `${currentUser.name} started a thread`,
          lastMessageSenderId: currentUser.id,
          lastMessageAt: now,
          lastMessageStatus: 'sent',
          pinnedBy: [],
          mutedBy: [],
          archivedBy: [],
          createdAt: now,
        };
        store.conversations.push(conv);
        scheduleSave();
        reply('conversation:upserted', conv);
        broadcastToParticipants(conv.participantIds, {
          type: 'conversation:upserted',
          payload: conv,
        });
        return;
      }

      if (msg.type === 'conversation:rss') {
        const title = sanitizeText(payload.title, 100) || 'RSS Feed';
        const feedUrl = sanitizeText(payload.feedUrl, 500);
        if (!/^https?:\/\/.+/i.test(feedUrl)) {
          reply('error', { message: 'Enter a valid RSS feed URL.' });
          return;
        }
        const participantIdsRaw: unknown[] = Array.isArray(payload.participantIds) ? payload.participantIds : [];
        const validSet = new Set<string>([currentUser.id]);
        for (const id of participantIdsRaw) {
          if (typeof id === 'string' && store.users.some((u) => u.id === id)) {
            validSet.add(id);
          }
        }
        const now = new Date().toISOString();
        const conv: StoredConversation = {
          id: crypto.randomUUID(),
          type: 'group',
          title,
          description: feedUrl,
          avatarUrl: '',
          participantIds: Array.from(validSet),
          directKey: 'rss',
          createdBy: currentUser.id,
          lastMessageText: 'RSS Bot connected',
          lastMessageSenderId: currentUser.id,
          lastMessageAt: now,
          lastMessageStatus: 'sent',
          pinnedBy: [],
          mutedBy: [],
          archivedBy: [],
          createdAt: now,
        };
        store.conversations.push(conv);
        scheduleSave();
        reply('conversation:upserted', conv);
        broadcastToParticipants(conv.participantIds, {
          type: 'conversation:upserted',
          payload: conv,
        });
        return;
      }

      if (msg.type === 'conversation:bot') {
        const title = sanitizeText(payload.title, 100) || 'AI Bot';
        const configJson = sanitizeText(payload.configJson, 2000);
        // Never allow API keys to be stored inside the shared conversation record
        if (/sk-[a-zA-Z0-9_-]{16,}|AIza[a-zA-Z0-9_-]{20,}/i.test(configJson)) {
          reply('error', { message: 'API keys cannot be stored in conversation metadata.' });
          return;
        }
        const participantIdsRaw: unknown[] = Array.isArray(payload.participantIds) ? payload.participantIds : [];
        const validSet = new Set<string>([currentUser.id]);
        for (const id of participantIdsRaw) {
          if (typeof id === 'string' && store.users.some((u) => u.id === id)) {
            validSet.add(id);
          }
        }
        const now = new Date().toISOString();
        const conv: StoredConversation = {
          id: crypto.randomUUID(),
          type: 'group',
          title,
          description: configJson,
          avatarUrl: '',
          participantIds: Array.from(validSet),
          directKey: 'bot',
          createdBy: currentUser.id,
          lastMessageText: 'AI Bot connected',
          lastMessageSenderId: currentUser.id,
          lastMessageAt: now,
          lastMessageStatus: 'sent',
          pinnedBy: [],
          mutedBy: [],
          archivedBy: [],
          createdAt: now,
        };
        store.conversations.push(conv);
        scheduleSave();
        reply('conversation:upserted', conv);
        broadcastToParticipants(conv.participantIds, {
          type: 'conversation:upserted',
          payload: conv,
        });
        return;
      }

      if (msg.type === 'conversation:pref') {
        const conv = store.conversations.find((c) => c.id === payload.conversationId);
        if (!conv || !conv.participantIds.includes(currentUser.id)) return;
        const field = payload.field as 'pinnedBy' | 'mutedBy' | 'archivedBy';
        if (!['pinnedBy', 'mutedBy', 'archivedBy'].includes(field)) return;
        const active = Boolean(payload.active);
        const set = new Set(conv[field]);
        if (active) set.add(currentUser.id);
        else set.delete(currentUser.id);
        conv[field] = Array.from(set);
        scheduleSave();
        broadcastToParticipants(conv.participantIds, {
          type: 'conversation:upserted',
          payload: conv,
        });
        return;
      }

      if (msg.type === 'conversation:clear') {
        const conv = store.conversations.find((c) => c.id === payload.conversationId);
        if (!conv || !conv.participantIds.includes(currentUser.id)) return;
        store.messages = store.messages.filter((m) => m.conversationId !== conv.id);
        conv.lastMessageText = '';
        conv.lastMessageSenderId = '';
        scheduleSave();
        broadcastToParticipants(conv.participantIds, {
          type: 'conversation:cleared',
          payload: { conversationId: conv.id, conversation: conv },
        });
        return;
      }

      if (msg.type === 'message:send') {
        const conv = store.conversations.find((c) => c.id === payload.conversationId);
        if (!conv || !conv.participantIds.includes(currentUser.id)) {
          reply('error', { message: 'Conversation not found.' });
          return;
        }
        const messageId = sanitizeText(payload.id, 80) || crypto.randomUUID();
        // Idempotency guard against retries/reconnection duplicates
        const existing = store.messages.find((m) => m.id === messageId);
        if (existing) {
          reply('message:created', existing);
          return;
        }

        const msgType = ['text', 'image', 'file', 'audio'].includes(payload.type) ? payload.type : 'text';
        const text = sanitizeText(payload.text, 4000);
        const rawSnap = payload.attachment?.snap;
        const snapMeta: StoredSnapMeta | undefined =
          rawSnap && rawSnap.isSnap
            ? {
                isSnap: true,
                mediaKind: rawSnap.mediaKind === 'video' ? 'video' : 'image',
                maxViews: Number(rawSnap.maxViews) === 2 ? 2 : 1,
                views: {},
                replayedBy: [],
              }
            : undefined;

        const rawRss = payload.attachment?.rss;
        const rssMeta: StoredRssMeta | undefined =
          rawRss && rawRss.isRss
            ? {
                isRss: true,
                guid: sanitizeText(rawRss.guid, 240) || messageId,
                title: sanitizeText(rawRss.title, 220) || 'RSS Article',
                link: sanitizeText(rawRss.link, 500),
                summary: sanitizeText(rawRss.summary, 400),
                sourceName: sanitizeText(rawRss.sourceName, 100) || 'RSS Bot',
                imageUrl: sanitizeText(rawRss.imageUrl, 500) || undefined,
                pubDate: sanitizeText(rawRss.pubDate, 80) || undefined,
              }
            : undefined;

        const rawBot = payload.attachment?.bot;
        const botMeta: StoredBotMeta | undefined =
          rawBot && rawBot.isBot
            ? {
                isBot: true,
                provider:
                  rawBot.provider === 'openai' || rawBot.provider === 'mcp'
                    ? rawBot.provider
                    : 'gemini',
                botName: sanitizeText(rawBot.botName, 80) || 'AI Bot',
                model: sanitizeText(rawBot.model, 80) || undefined,
                toolName: sanitizeText(rawBot.toolName, 80) || undefined,
                isError: Boolean(rawBot.isError),
              }
            : undefined;
        const pollMeta = sanitizePollInput(payload.attachment?.poll);
        const rawDb = payload.attachment?.database;
        const validDbTones = new Set(['neutral', 'blue', 'green', 'red']);
        const databaseMeta: StoredDatabaseMeta | undefined =
          rawDb && rawDb.isDatabase === true
            ? (() => {
                const rawStatuses = Array.isArray(rawDb.statuses) ? rawDb.statuses : [];
                const statuses: StoredDatabaseStatus[] = (
                  rawStatuses.length > 0
                    ? rawStatuses
                    : [
                        { id: 'not-started', label: 'Not started', tone: 'neutral' },
                        { id: 'in-progress', label: 'In progress', tone: 'blue' },
                        { id: 'done', label: 'Done', tone: 'green' },
                        { id: 'blocked', label: 'Blocked', tone: 'red' },
                      ]
                )
                  .slice(0, 8)
                  .map((st: any) => ({
                    id: sanitizeText(String(st?.id || ''), 32) || crypto.randomUUID().slice(0, 8),
                    label: sanitizeText(String(st?.label || ''), 32) || 'Status',
                    tone: validDbTones.has(st?.tone) ? st.tone : 'neutral',
                  }));
                const rawRows = Array.isArray(rawDb.rows) ? rawDb.rows : [];
                const rows: StoredDatabaseRow[] = rawRows.slice(0, 60).map((row: any) => ({
                  id: sanitizeText(String(row?.id || ''), 40) || crypto.randomUUID().slice(0, 10),
                  text: sanitizeText(String(row?.text || ''), 240),
                  statusId: sanitizeText(String(row?.statusId || ''), 32) || statuses[0]?.id || 'not-started',
                  done: Boolean(row?.done),
                  date:
                    typeof row?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.date)
                      ? row.date
                      : undefined,
                  updatedBy: currentUser.name,
                  updatedAt: new Date().toISOString(),
                }));
                return {
                  isDatabase: true as const,
                  title: sanitizeText(String(rawDb.title || ''), 140) || 'Database',
                  description: sanitizeText(String(rawDb.description || ''), 300) || undefined,
                  statuses,
                  rows,
                };
              })()
            : undefined;
        const notionBlockMeta: StoredNotionBlockMeta | undefined =
          payload.attachment?.notionBlock?.isContent === true
            ? { isContent: true, align: 'left' }
            : undefined;
        const rawCall = payload.attachment?.call;
        const callMeta: StoredAttachment['call'] =
          rawCall && rawCall.isCall
            ? {
                isCall: true,
                callType: rawCall.callType === 'video' ? 'video' : 'audio',
                status:
                  rawCall.status === 'missed' ||
                  rawCall.status === 'declined' ||
                  rawCall.status === 'canceled'
                    ? rawCall.status
                    : 'completed',
                durationSeconds:
                  typeof rawCall.durationSeconds === 'number' && Number.isFinite(rawCall.durationSeconds)
                    ? Math.max(0, Math.round(rawCall.durationSeconds))
                    : undefined,
              }
            : undefined;
        const attachment: StoredAttachment | undefined =
          payload.attachment &&
          (typeof payload.attachment.url === 'string' ||
            rssMeta ||
            botMeta ||
            pollMeta ||
            databaseMeta ||
            notionBlockMeta ||
            callMeta)
            ? {
                id: sanitizeText(payload.attachment.id, 80) || crypto.randomUUID(),
                name:
                  sanitizeText(payload.attachment.name, 140) ||
                  (pollMeta ? pollMeta.question : databaseMeta ? databaseMeta.title : callMeta ? 'Call' : 'Attachment'),
                mimeType: sanitizeText(payload.attachment.mimeType, 100) || 'application/octet-stream',
                size: Number(payload.attachment.size) || 0,
                url: sanitizeText(payload.attachment.url, 500),
                duration: typeof payload.attachment.duration === 'number' ? payload.attachment.duration : undefined,
                snap: snapMeta,
                rss: rssMeta,
                bot: botMeta,
                poll: pollMeta,
                database: databaseMeta,
                notionBlock: notionBlockMeta,
                call: callMeta,
              }
            : undefined;

        if (!text && !attachment) return;

        const now = new Date().toISOString();
        const othersOnline = conv.participantIds.some((pid) => pid !== currentUser.id && isUserOnline(pid));
        const deleteAfterViewing =
          rssMeta || botMeta || pollMeta || databaseMeta || callMeta
            ? false
            : msgType === 'text'
              ? payload.deleteAfterViewing !== false
              : false;
        const message: StoredMessage = {
          id: messageId,
          conversationId: conv.id,
          senderId: currentUser.id,
          senderName: rssMeta ? rssMeta.sourceName : botMeta ? botMeta.botName : currentUser.name,
          text: pollMeta ? pollMeta.question : text,
          type: msgType,
          attachment,
          replyToId: sanitizeText(payload.replyToId, 80) || undefined,
          replyPreview: sanitizeText(payload.replyPreview, 240) || undefined,
          replySenderName: sanitizeText(payload.replySenderName, 80) || undefined,
          reactions: {},
          readBy: [currentUser.id],
          starredBy: [],
          edited: false,
          deleted: false,
          deleteAfterViewing,
          expiredBy: [],
          forwarded: payload.forwarded ? true : undefined,
          forwardedFromName: payload.forwarded ? sanitizeText(payload.forwardedFromName, 80) || undefined : undefined,
          createdAt: now,
        };

        store.messages.push(message);
        const isSnapMessage = Boolean(message.attachment?.snap?.isSnap);
        if (!isSnapMessage) {
          conv.lastMessageText = computeMessagePreview(message);
          conv.lastMessageSenderId = currentUser.id;
          conv.lastMessageAt = now;
          conv.lastMessageStatus = othersOnline ? 'delivered' : 'sent';
        }
        scheduleSave();

        broadcastToParticipants(conv.participantIds, {
          type: 'message:created',
          payload: message,
        });
        if (!isSnapMessage) {
          broadcastToParticipants(conv.participantIds, {
            type: 'conversation:upserted',
            payload: conv,
          });
        }
        sendPushForMessage(conv, message);
        return;
      }

      if (msg.type === 'message:edit') {
        const message = store.messages.find((m) => m.id === payload.messageId);
        if (!message || message.senderId !== currentUser.id || message.deleted) return;
        const conv = store.conversations.find((c) => c.id === message.conversationId);
        if (!conv) return;
        const nextText = sanitizeText(payload.text, 4000);
        if (!nextText) return;
        message.text = nextText;
        message.edited = true;
        const lastMsg = store.messages.filter((m) => m.conversationId === conv.id).slice(-1)[0];
        if (lastMsg && lastMsg.id === message.id) {
          conv.lastMessageText = computeMessagePreview(message);
          broadcastToParticipants(conv.participantIds, { type: 'conversation:upserted', payload: conv });
        }
        scheduleSave();
        broadcastToParticipants(conv.participantIds, { type: 'message:updated', payload: message });
        return;
      }

      if (msg.type === 'message:delete') {
        const message = store.messages.find((m) => m.id === payload.messageId);
        if (!message || message.senderId !== currentUser.id) return;
        const conv = store.conversations.find((c) => c.id === message.conversationId);
        if (!conv) return;
        message.deleted = true;
        message.text = '';
        message.attachment = undefined;
        const lastMsg = store.messages.filter((m) => m.conversationId === conv.id).slice(-1)[0];
        if (lastMsg && lastMsg.id === message.id) {
          conv.lastMessageText = 'This message was deleted';
          broadcastToParticipants(conv.participantIds, { type: 'conversation:upserted', payload: conv });
        }
        scheduleSave();
        broadcastToParticipants(conv.participantIds, { type: 'message:updated', payload: message });
        return;
      }

      if (msg.type === 'message:react') {
        const message = store.messages.find((m) => m.id === payload.messageId);
        if (!message || message.deleted) return;
        const conv = store.conversations.find((c) => c.id === message.conversationId);
        if (!conv || !conv.participantIds.includes(currentUser.id)) return;
        const emoji = sanitizeText(payload.emoji, 12);
        if (!emoji) return;
        const users = new Set(message.reactions[emoji] || []);
        if (users.has(currentUser.id)) users.delete(currentUser.id);
        else users.add(currentUser.id);
        if (users.size === 0) delete message.reactions[emoji];
        else message.reactions[emoji] = Array.from(users);
        scheduleSave();
        broadcastToParticipants(conv.participantIds, { type: 'message:updated', payload: message });
        return;
      }

      if (msg.type === 'message:star') {
        const message = store.messages.find((m) => m.id === payload.messageId);
        if (!message) return;
        const conv = store.conversations.find((c) => c.id === message.conversationId);
        if (!conv || !conv.participantIds.includes(currentUser.id)) return;
        const set = new Set(message.starredBy);
        if (set.has(currentUser.id)) set.delete(currentUser.id);
        else set.add(currentUser.id);
        message.starredBy = Array.from(set);
        scheduleSave();
        broadcastToParticipants(conv.participantIds, { type: 'message:updated', payload: message });
        return;
      }

      if (msg.type === 'message:pin') {
        const message = store.messages.find((m) => m.id === payload.messageId);
        if (!message || message.deleted) return;
        const conv = store.conversations.find((c) => c.id === message.conversationId);
        if (!conv || !conv.participantIds.includes(currentUser.id)) return;
        const nextPinned = !message.pinned;
        message.pinned = nextPinned;
        message.pinnedBy = nextPinned ? currentUser.id : undefined;
        message.pinnedAt = nextPinned ? new Date().toISOString() : undefined;
        if (nextPinned) {
          message.deleteAfterViewing = false;
        }
        scheduleSave();
        broadcastToParticipants(conv.participantIds, { type: 'message:updated', payload: message });
        return;
      }

      if (msg.type === 'message:poll-vote') {
        const message = store.messages.find((m) => m.id === payload.messageId);
        if (!message || message.deleted || !message.attachment?.poll?.isPoll) return;
        const conv = store.conversations.find((c) => c.id === message.conversationId);
        if (!conv || !conv.participantIds.includes(currentUser.id)) return;
        const poll = message.attachment.poll;
        if (poll.closed) return;
        const optionId = sanitizeText(payload.optionId, 40);
        const target = poll.options.find((o) => o.id === optionId);
        if (!target) return;
        const alreadyVoted = target.votes.includes(currentUser.id);
        if (poll.allowMultiple) {
          target.votes = alreadyVoted
            ? target.votes.filter((uid) => uid !== currentUser.id)
            : [...target.votes, currentUser.id];
        } else {
          for (const opt of poll.options) {
            opt.votes = opt.votes.filter((uid) => uid !== currentUser.id);
          }
          if (!alreadyVoted) {
            target.votes.push(currentUser.id);
          }
        }
        scheduleSave();
        broadcastToParticipants(conv.participantIds, { type: 'message:updated', payload: message });
        return;
      }

      if (msg.type === 'message:poll-close') {
        const message = store.messages.find((m) => m.id === payload.messageId);
        if (!message || message.deleted || !message.attachment?.poll?.isPoll) return;
        if (message.senderId !== currentUser.id) {
          reply('error', { message: 'Only the poll creator can close this poll.' });
          return;
        }
        const conv = store.conversations.find((c) => c.id === message.conversationId);
        if (!conv || !conv.participantIds.includes(currentUser.id)) return;
        message.attachment.poll.closed = true;
        scheduleSave();
        broadcastToParticipants(conv.participantIds, { type: 'message:updated', payload: message });
        return;
      }

      if (msg.type === 'message:database-update') {
        const message = store.messages.find((m) => m.id === payload.messageId);
        if (!message || message.deleted || !message.attachment?.database?.isDatabase) return;
        const conv = store.conversations.find((c) => c.id === message.conversationId);
        if (!conv || !conv.participantIds.includes(currentUser.id)) return;
        const incoming = payload.database;
        if (!incoming || typeof incoming !== 'object') return;
        const validTones = new Set(['neutral', 'blue', 'green', 'red']);
        const rawStatuses = Array.isArray(incoming.statuses) ? incoming.statuses : message.attachment.database.statuses;
        const statuses = rawStatuses
          .slice(0, 8)
          .map((st: any) => ({
            id: sanitizeText(String(st?.id || ''), 32) || crypto.randomUUID().slice(0, 8),
            label: sanitizeText(String(st?.label || ''), 32) || 'Status',
            tone: validTones.has(st?.tone) ? st.tone : 'neutral',
          }));
        const rawRows = Array.isArray(incoming.rows) ? incoming.rows : [];
        const rows = rawRows.slice(0, 60).map((row: any) => ({
          id: sanitizeText(String(row?.id || ''), 40) || crypto.randomUUID().slice(0, 10),
          text: sanitizeText(String(row?.text || ''), 240),
          statusId: sanitizeText(String(row?.statusId || ''), 32) || statuses[0]?.id || 'not-started',
          done: Boolean(row?.done),
          date:
            typeof row?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.date)
              ? row.date
              : undefined,
          updatedBy: currentUser.name,
          updatedAt: new Date().toISOString(),
        }));
        message.attachment.database = {
          isDatabase: true,
          title: sanitizeText(String(incoming.title || message.attachment.database.title), 140) || 'Database',
          description: sanitizeText(String(incoming.description || ''), 300) || undefined,
          statuses,
          rows,
        };
        scheduleSave();
        broadcastToParticipants(conv.participantIds, { type: 'message:updated', payload: message });
        return;
      }

      if (msg.type === 'scheduled:list') {
        const items = store.scheduledMessages
          .filter((sm) => sm.senderId === currentUser.id)
          .sort((a, b) => a.sendAt.localeCompare(b.sendAt));
        reply('scheduled:list', { scheduledMessages: items });
        return;
      }

      if (msg.type === 'scheduled:create') {
        const conv = store.conversations.find((c) => c.id === payload.conversationId);
        if (!conv || !conv.participantIds.includes(currentUser.id)) {
          reply('error', { message: 'Conversation not found.' });
          return;
        }
        const mineCount = store.scheduledMessages.filter((sm) => sm.senderId === currentUser.id).length;
        if (mineCount >= 50) {
          reply('error', { message: 'Maximum of 50 scheduled messages reached.' });
          return;
        }
        const sendAtRaw = typeof payload.sendAt === 'string' ? payload.sendAt : '';
        const sendAtMs = new Date(sendAtRaw).getTime();
        const nowMs = Date.now();
        if (!Number.isFinite(sendAtMs) || sendAtMs < nowMs + 5000 || sendAtMs > nowMs + 365 * 24 * 60 * 60 * 1000) {
          reply('error', { message: 'Pick a future time (at least 5 seconds from now, within 1 year).' });
          return;
        }
        const pollMeta = sanitizePollInput(payload.poll);
        const text = sanitizeText(payload.text, 4000);
        if (!text && !pollMeta) {
          reply('error', { message: 'Message text or poll is required.' });
          return;
        }
        const scheduled: StoredScheduledMessage = {
          id: crypto.randomUUID(),
          conversationId: conv.id,
          senderId: currentUser.id,
          senderName: currentUser.name,
          text: pollMeta ? pollMeta.question : text,
          sendAt: new Date(sendAtMs).toISOString(),
          deleteAfterViewing: pollMeta ? false : payload.deleteAfterViewing !== false,
          poll: pollMeta,
          createdAt: new Date().toISOString(),
        };
        store.scheduledMessages.push(scheduled);
        scheduleSave();
        reply('scheduled:upserted', scheduled);
        broadcastToParticipants([currentUser.id], { type: 'scheduled:upserted', payload: scheduled });
        return;
      }

      if (msg.type === 'scheduled:cancel') {
        const idx = store.scheduledMessages.findIndex((sm) => sm.id === payload.scheduledId);
        if (idx === -1 || store.scheduledMessages[idx].senderId !== currentUser.id) {
          reply('error', { message: 'Scheduled message not found.' });
          return;
        }
        const [removed] = store.scheduledMessages.splice(idx, 1);
        scheduleSave();
        reply('scheduled:deleted', { ok: true, scheduledId: removed.id });
        broadcastToParticipants([currentUser.id], {
          type: 'scheduled:deleted',
          payload: { scheduledId: removed.id },
        });
        return;
      }

      if (msg.type === 'scheduled:send-now') {
        const idx = store.scheduledMessages.findIndex((sm) => sm.id === payload.scheduledId);
        if (idx === -1 || store.scheduledMessages[idx].senderId !== currentUser.id) {
          reply('error', { message: 'Scheduled message not found.' });
          return;
        }
        const [item] = store.scheduledMessages.splice(idx, 1);
        const sent = dispatchScheduledMessage(item);
        scheduleSave();
        reply('scheduled:sent', sent);
        return;
      }

      if (msg.type === 'message:snap-view') {
        const message = store.messages.find((m) => m.id === payload.messageId);
        if (!message || !message.attachment?.snap?.isSnap) {
          reply('message:snap-view', null);
          return;
        }
        const conv = store.conversations.find((c) => c.id === message.conversationId);
        if (!conv || !conv.participantIds.includes(currentUser.id)) {
          reply('message:snap-view', null);
          return;
        }
        const action = payload.action === 'replay' ? 'replay' : 'view';
        const snap = message.attachment.snap;
        const prevViews = snap.views[currentUser.id] || 0;
        const replayedSet = new Set(snap.replayedBy || []);

        if (action === 'replay') {
          if (replayedSet.has(currentUser.id) || prevViews >= 2) {
            reply('message:snap-view', message);
            return;
          }
          replayedSet.add(currentUser.id);
        } else if (prevViews >= 1) {
          reply('message:snap-view', message);
          return;
        }

        snap.views[currentUser.id] = prevViews + 1;
        snap.maxViews = Math.max(snap.maxViews || 1, action === 'replay' ? 2 : 1);
        snap.replayedBy = Array.from(replayedSet);
        if (!message.readBy.includes(currentUser.id)) {
          message.readBy.push(currentUser.id);
        }

        const recipients = conv.participantIds.filter((uid) => uid !== message.senderId);
        const allFullyViewed =
          recipients.length > 0 &&
          recipients.every((uid) => {
            const v = snap.views[uid] || 0;
            return v >= 2 || (v >= 1 && replayedSet.has(uid));
          });
        if (allFullyViewed) {
          message.attachment.url = '';
        }

        scheduleSave();
        broadcastToParticipants(conv.participantIds, { type: 'message:updated', payload: message });
        reply('message:snap-view', message);
        return;
      }

      if (msg.type === 'message:expire') {
        const conv = store.conversations.find((c) => c.id === payload.conversationId);
        if (!conv || !conv.participantIds.includes(currentUser.id)) return;
        const ids = Array.isArray(payload.messageIds) ? payload.messageIds.map(String) : [];
        let changed = false;
        for (const id of ids) {
          const message = store.messages.find((m) => m.id === id && m.conversationId === conv.id);
          if (!message || message.deleted || message.type !== 'text') continue;
          if (message.deleteAfterViewing === false) continue;
          if (message.starredBy.includes(currentUser.id)) continue;
          if (message.pinned) continue;
          if (message.attachment?.poll?.isPoll || message.attachment?.database?.isDatabase || message.attachment?.call?.isCall) continue;

          const expired = new Set(message.expiredBy || []);
          expired.add(currentUser.id);
          message.expiredBy = Array.from(expired);
          if (conv.type === 'direct' && message.senderId !== currentUser.id) {
            message.deleted = true;
            message.text = '';
          }
          changed = true;
          broadcastToParticipants(conv.participantIds, { type: 'message:updated', payload: message });
        }
        if (changed) {
          const lastMsg = store.messages.filter((m) => m.conversationId === conv.id).slice(-1)[0];
          if (lastMsg && lastMsg.deleted) {
            conv.lastMessageText = 'Disappeared after viewing';
            broadcastToParticipants(conv.participantIds, { type: 'conversation:upserted', payload: conv });
          }
          scheduleSave();
        }
        return;
      }

      if (msg.type === 'conversation:read') {
        const conv = store.conversations.find((c) => c.id === payload.conversationId);
        if (!conv || !conv.participantIds.includes(currentUser.id)) return;
        const updatedMessages: StoredMessage[] = [];
        for (const m of store.messages) {
          if (
            m.conversationId === conv.id &&
            !m.attachment?.snap?.isSnap &&
            !m.readBy.includes(currentUser.id)
          ) {
            m.readBy.push(currentUser.id);
            updatedMessages.push(m);
          }
        }
        if (updatedMessages.length > 0) {
          if (conv.lastMessageSenderId && conv.lastMessageSenderId !== currentUser.id) {
            conv.lastMessageStatus = 'read';
          }
          scheduleSave();
          broadcastToParticipants(conv.participantIds, {
            type: 'messages:read',
            payload: {
              conversationId: conv.id,
              userId: currentUser.id,
              messageIds: updatedMessages.map((m) => m.id),
            },
          });
          broadcastToParticipants(conv.participantIds, {
            type: 'conversation:upserted',
            payload: conv,
          });
        }
        return;
      }

      if (msg.type === 'typing:update') {
        const conv = store.conversations.find((c) => c.id === payload.conversationId);
        if (!conv || !conv.participantIds.includes(currentUser.id)) return;
        broadcastToParticipants(
          conv.participantIds.filter((pid) => pid !== currentUser.id),
          {
            type: 'typing:update',
            payload: {
              conversationId: conv.id,
              userId: currentUser.id,
              userName: currentUser.name,
              isTyping: Boolean(payload.isTyping),
            },
          }
        );
        return;
      }

      if (msg.type === 'post:list') {
        const sorted = [...store.posts].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        reply('post:list', { posts: sorted });
        return;
      }

      if (msg.type === 'post:create') {
        const caption = sanitizeText(payload.caption, 2000);
        const rawMedia = payload.media as StoredAttachment | undefined;
        const media =
          rawMedia && typeof rawMedia.url === 'string' && rawMedia.url.startsWith('/api/uploads/')
            ? {
                id: sanitizeText(rawMedia.id, 80),
                name: sanitizeText(rawMedia.name, 140),
                mimeType: sanitizeText(rawMedia.mimeType, 80),
                size: Number(rawMedia.size) || 0,
                url: rawMedia.url,
              }
            : undefined;
        if (!caption && !media) {
          reply('error', { message: 'Add a photo or caption to post.' });
          return;
        }
        const post: StoredPost = {
          id: crypto.randomUUID(),
          authorId: currentUser.id,
          authorName: currentUser.name,
          caption,
          media,
          likes: [],
          createdAt: new Date().toISOString(),
        };
        store.posts.unshift(post);
        scheduleSave();
        reply('post:upserted', post);
        broadcastAll({ type: 'post:upserted', payload: post });
        return;
      }

      if (msg.type === 'post:like') {
        const post = store.posts.find((p) => p.id === payload.postId);
        if (!post) {
          reply('error', { message: 'Post not found.' });
          return;
        }
        const set = new Set(post.likes);
        if (set.has(currentUser.id)) set.delete(currentUser.id);
        else set.add(currentUser.id);
        post.likes = Array.from(set);
        scheduleSave();
        reply('post:upserted', post);
        broadcastAll({ type: 'post:upserted', payload: post });
        return;
      }

      if (msg.type === 'post:delete') {
        const idx = store.posts.findIndex((p) => p.id === payload.postId);
        if (idx === -1 || store.posts[idx].authorId !== currentUser.id) {
          reply('error', { message: 'Cannot delete post.' });
          return;
        }
        const [removed] = store.posts.splice(idx, 1);
        scheduleSave();
        reply('post:deleted', { ok: true, postId: removed.id });
        broadcastAll({ type: 'post:deleted', payload: { postId: removed.id } });
        return;
      }

      if (msg.type === 'status:list') {
        const now = Date.now();
        store.statuses = store.statuses.filter((s) => new Date(s.expiresAt).getTime() > now);
        const sorted = [...store.statuses].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        reply('status:list', { statuses: sorted });
        return;
      }

      if (msg.type === 'status:create') {
        const caption = sanitizeText(payload.caption, 400);
        const rawMedia = payload.media as StoredAttachment | undefined;
        const media =
          rawMedia && typeof rawMedia.url === 'string' && rawMedia.url.startsWith('/api/uploads/')
            ? {
                id: sanitizeText(rawMedia.id, 80),
                name: sanitizeText(rawMedia.name, 140),
                mimeType: sanitizeText(rawMedia.mimeType, 80),
                size: Number(rawMedia.size) || 0,
                url: rawMedia.url,
              }
            : undefined;
        if (!caption && !media) {
          reply('error', { message: 'Add a photo, video, or text for your status.' });
          return;
        }
        const nowDate = new Date();
        const status: StoredStatus = {
          id: crypto.randomUUID(),
          authorId: currentUser.id,
          authorName: currentUser.name,
          caption,
          media,
          bgColor: sanitizeText(payload.bgColor, 24) || 'obsidian',
          viewedBy: [currentUser.id],
          likes: [],
          createdAt: nowDate.toISOString(),
          expiresAt: new Date(nowDate.getTime() + 24 * 60 * 60 * 1000).toISOString(),
        };
        store.statuses.push(status);
        scheduleSave();
        reply('status:upserted', status);
        broadcastAll({ type: 'status:upserted', payload: status });
        return;
      }

      if (msg.type === 'status:view') {
        const status = store.statuses.find((s) => s.id === payload.statusId);
        if (!status) {
          reply('status:upserted', null);
          return;
        }
        if (!status.viewedBy.includes(currentUser.id)) {
          status.viewedBy.push(currentUser.id);
          scheduleSave();
          broadcastAll({ type: 'status:upserted', payload: status });
        }
        reply('status:upserted', status);
        return;
      }

      if (msg.type === 'status:like') {
        const status = store.statuses.find((s) => s.id === payload.statusId);
        if (!status) {
          reply('error', { message: 'Status not found.' });
          return;
        }
        const set = new Set(status.likes);
        if (set.has(currentUser.id)) set.delete(currentUser.id);
        else set.add(currentUser.id);
        status.likes = Array.from(set);
        scheduleSave();
        reply('status:upserted', status);
        broadcastAll({ type: 'status:upserted', payload: status });
        return;
      }

      if (msg.type === 'status:delete') {
        const idx = store.statuses.findIndex((s) => s.id === payload.statusId);
        if (idx === -1 || store.statuses[idx].authorId !== currentUser.id) {
          reply('error', { message: 'Cannot delete status.' });
          return;
        }
        const [removed] = store.statuses.splice(idx, 1);
        scheduleSave();
        reply('status:deleted', { ok: true, statusId: removed.id });
        broadcastAll({ type: 'status:deleted', payload: { statusId: removed.id } });
      }
    });

    ws.on('close', () => {
      const sigUid = socketSignalUsers.get(ws);
      socketSignalUsers.delete(ws);
      if (sigUid) {
        const sigSet = signalSockets.get(sigUid);
        if (sigSet) {
          sigSet.delete(ws);
          if (sigSet.size === 0) signalSockets.delete(sigUid);
        }
      }

      const uid = socketUsers.get(ws);
      socketUsers.delete(ws);
      if (uid) {
        const set = userSockets.get(uid);
        if (set) {
          set.delete(ws);
          if (set.size === 0) userSockets.delete(uid);
        }
        const user = store.users.find((u) => u.id === uid);
        if (user) {
          user.lastSeen = new Date().toISOString();
          scheduleSave();
          broadcastAll({ type: 'profile:updated', payload: publicUser(user) });
        }
      }

      const disconnectedUid = sigUid || uid;
      if (disconnectedUid && !isCallReachable(disconnectedUid)) {
        for (const [callId, session] of activeCalls.entries()) {
          if (!session.participantIds.includes(disconnectedUid)) continue;
          if (session.acceptedIds.has(disconnectedUid)) {
            session.acceptedIds.delete(disconnectedUid);
            const durationSeconds = computeCallDurationSeconds(session);
            if (!session.isGroup || (session.status === 'ringing' && session.callerId === disconnectedUid) || session.acceptedIds.size < 2) {
              const wasRingingCaller = session.status === 'ringing' && session.callerId === disconnectedUid;
              const pendingInvitees = session.participantIds.filter(
                (id) => id !== session.callerId && !session.acceptedIds.has(id) && !session.rejectedIds.has(id)
              );
              activeCalls.delete(callId);
              broadcastCallSignal(session.participantIds, {
                type: 'call:ended',
                payload: {
                  callId,
                  endedBy: disconnectedUid,
                  reason: wasRingingCaller ? 'canceled' : 'ended',
                  durationSeconds,
                },
              });
              if (wasRingingCaller) {
                sendCallEndedPush(pendingInvitees, session, 'canceled');
              } else {
                sendCallEndedPush(pendingInvitees, session, 'ended');
              }
            } else {
              broadcastCallSignal(session.participantIds, {
                type: 'call:peer-left',
                payload: { callId, userId: disconnectedUid, activeUserIds: Array.from(session.acceptedIds) },
              });
            }
          }
        }
      }
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Relay server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
