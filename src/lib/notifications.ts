import type { ChatConversation, ChatMessage } from '../types/chat';

export interface NotificationPrefs {
  enabled: boolean;
  sound: boolean;
  desktop: boolean;
  previews: boolean;
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  enabled: true,
  sound: true,
  desktop: true,
  previews: true,
};

const STORAGE_KEY = 'gvone_notification_prefs_v1';
const SOUND_COOLDOWN_MS = 900;
const BASE_TITLE = 'Gvone — Real-time Chat';

let sharedAudioCtx: AudioContext | null = null;
let lastSoundPlayedAt = 0;

export function loadNotificationPrefs(): NotificationPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_NOTIFICATION_PREFS };
    const parsed = JSON.parse(raw) as Partial<NotificationPrefs>;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : DEFAULT_NOTIFICATION_PREFS.enabled,
      sound: typeof parsed.sound === 'boolean' ? parsed.sound : DEFAULT_NOTIFICATION_PREFS.sound,
      desktop: typeof parsed.desktop === 'boolean' ? parsed.desktop : DEFAULT_NOTIFICATION_PREFS.desktop,
      previews: typeof parsed.previews === 'boolean' ? parsed.previews : DEFAULT_NOTIFICATION_PREFS.previews,
    };
  } catch {
    return { ...DEFAULT_NOTIFICATION_PREFS };
  }
}

export function saveNotificationPrefs(prefs: NotificationPrefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted' || Notification.permission === 'denied') {
    return Notification.permission;
  }
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch {
    // Legacy callback-style fallback (older Safari)
    return new Promise((resolve) => {
      try {
        Notification.requestPermission((perm) => resolve(perm));
      } catch {
        resolve('denied');
      }
    });
  }
}

export function isLikelyStandaloneIOS(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent || '';
  const isIOS = /iPad|iPhone|iPod/i.test(ua);
  if (!isIOS) return false;
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    Boolean((window.navigator as unknown as { standalone?: boolean }).standalone);
  return !isStandalone;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function unlockNotificationAudio(): void {
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  } catch {
    // Ignore
  }
}

export function triggerNotificationVibration(): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([120, 60, 120]);
    }
  } catch {
    // Ignore on browsers that block vibration
  }
}

export function playMessageAlertSound(force = false): void {
  const nowMs = Date.now();
  if (!force && nowMs - lastSoundPlayedAt < SOUND_COOLDOWN_MS) return;
  lastSoundPlayedAt = nowMs;

  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.connect(ctx.destination);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.085, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);

    // Subtle crisp two-tone chime (E5 -> A5)
    const notes = [659.25, 880.0];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.075);
      osc.connect(gain);
      osc.start(now + i * 0.075);
      osc.stop(now + i * 0.075 + 0.22);
    });
  } catch {
    // Autoplay blocked or Web Audio unavailable
  }
}

export function formatMessageAlertPreview(msg: ChatMessage, showPreview = true): string {
  if (!showPreview) return 'New message';
  if (msg.attachment?.snap?.isSnap) {
    return msg.attachment.snap.mediaKind === 'video' ? 'Sent a Snap video' : 'Sent a Snap photo';
  }
  if (msg.attachment?.call?.isCall) {
    const label = msg.attachment.call.callType === 'video' ? 'video call' : 'voice call';
    if (msg.attachment.call.status === 'missed') return `Missed ${label}`;
    if (msg.attachment.call.status === 'declined') return `Declined ${label}`;
    if (msg.attachment.call.status === 'canceled') return `Canceled ${label}`;
    return msg.attachment.call.callType === 'video' ? 'Video call' : 'Voice call';
  }
  if (msg.attachment?.poll?.isPoll) {
    return `Poll: ${msg.attachment.poll.question}`.slice(0, 120);
  }
  if (msg.attachment?.database?.isDatabase) {
    return `Database: ${msg.attachment.database.title}`.slice(0, 120);
  }
  if (msg.attachment?.rss?.isRss) {
    return (msg.attachment.rss.title || msg.text || 'New RSS article').slice(0, 120);
  }
  if (msg.type === 'image') {
    const trimmed = msg.text.trim();
    return trimmed ? `Photo: ${trimmed.slice(0, 100)}` : 'Sent a photo';
  }
  if (msg.type === 'audio') {
    return 'Sent a voice message';
  }
  if (msg.type === 'file') {
    return msg.attachment?.name ? `File: ${msg.attachment.name}` : 'Sent a file';
  }
  const clean = msg.text.replace(/\s+/g, ' ').trim();
  return clean ? clean.slice(0, 140) : 'New message';
}

export async function showSystemMessageNotification(options: {
  title: string;
  body: string;
  tag?: string;
  icon?: string;
  conversationId?: string;
  messageId?: string;
  onClick?: () => void;
}): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const iconUrl = options.icon || './pwa-192x192.png';
  const swOptions: NotificationOptions & { vibrate?: number[]; renotify?: boolean } = {
    body: options.body,
    tag: options.tag || (options.conversationId ? `gvone_conv_${options.conversationId}` : 'gvone_msg'),
    icon: iconUrl,
    badge: './pwa-192x192.png',
    renotify: true,
    silent: false,
    vibrate: [120, 60, 120],
    data: {
      conversationId: options.conversationId || '',
      messageId: options.messageId || '',
    },
  };

  // Prefer ServiceWorkerRegistration.showNotification (required on Android Chrome & iOS PWAs)
  if ('serviceWorker' in navigator) {
    try {
      const reg =
        (await navigator.serviceWorker.getRegistration()) ||
        (await Promise.race<ServiceWorkerRegistration | undefined>([
          navigator.serviceWorker.ready,
          new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 1500)),
        ]));
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(options.title, swOptions);
        return true;
      }
    } catch {
      // Fall through to standard Notification constructor
    }
  }

  // Fallback for desktop browsers without an active service worker
  try {
    const notification = new Notification(options.title, {
      body: options.body,
      tag: swOptions.tag,
      icon: iconUrl,
      badge: './pwa-192x192.png',
      silent: false,
    });
    notification.onclick = () => {
      try {
        window.focus();
      } catch {
        // Ignore
      }
      options.onClick?.();
      notification.close();
    };
    setTimeout(() => {
      notification.close();
    }, 5500);
    return true;
  } catch {
    return false;
  }
}

let savedNormalTitle = BASE_TITLE;
let callTitleTimer: ReturnType<typeof setInterval> | null = null;

export function updateDocumentTitleUnread(unreadCount: number): void {
  if (typeof document === 'undefined') return;
  savedNormalTitle = unreadCount > 0 ? `(${unreadCount > 99 ? '99+' : unreadCount}) ${BASE_TITLE}` : BASE_TITLE;
  if (!callTitleTimer) {
    document.title = savedNormalTitle;
  }
}

export function startIncomingCallTitleAlert(callerName: string, callType: 'audio' | 'video'): () => void {
  if (typeof document === 'undefined') return () => {};
  if (callTitleTimer) {
    clearInterval(callTitleTimer);
    callTitleTimer = null;
  }
  const label = callType === 'video' ? 'Video call' : 'Voice call';
  const alertTitle = `${label}: ${callerName}`;
  let toggle = true;
  document.title = alertTitle;
  callTitleTimer = setInterval(() => {
    toggle = !toggle;
    document.title = toggle ? alertTitle : savedNormalTitle;
  }, 950);

  return () => {
    if (callTitleTimer) {
      clearInterval(callTitleTimer);
      callTitleTimer = null;
    }
    document.title = savedNormalTitle;
  };
}

export function startCallVibrationLoop(): () => void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return () => {};
  }
  let stopped = false;
  const vibrateOnce = () => {
    if (stopped) return;
    try {
      navigator.vibrate([420, 200, 420]);
    } catch {
      // Blocked or unsupported
    }
  };
  vibrateOnce();
  const timer = setInterval(vibrateOnce, 2200);
  return () => {
    stopped = true;
    clearInterval(timer);
    try {
      navigator.vibrate(0);
    } catch {
      // Ignore
    }
  };
}

export function startCallToneLoop(kind: 'incoming' | 'outgoing'): () => void {
  let timer: ReturnType<typeof setInterval> | null = null;
  let stopped = false;

  const playBurst = () => {
    if (stopped) return;
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const now = ctx.currentTime;
      const gain = ctx.createGain();
      gain.connect(ctx.destination);

      if (kind === 'incoming') {
        // Warm, unmistakable dual-pulse ringtone (C5 -> E5 -> G5)
        const pattern = [
          { freq: 523.25, offset: 0, dur: 0.16 },
          { freq: 659.25, offset: 0.16, dur: 0.18 },
          { freq: 783.99, offset: 0.34, dur: 0.26 },
          { freq: 659.25, offset: 0.72, dur: 0.22 },
          { freq: 783.99, offset: 0.94, dur: 0.32 },
        ];
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.11, now + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.32);
        for (const note of pattern) {
          const osc = ctx.createOscillator();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(note.freq, now + note.offset);
          osc.connect(gain);
          osc.start(now + note.offset);
          osc.stop(now + note.offset + note.dur);
        }
      } else {
        // Soft ringback tone
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(440, now);
        const osc2 = ctx.createOscillator();
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(480, now);
        osc.connect(gain);
        osc2.connect(gain);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.035, now + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.05);
        osc.start(now);
        osc2.start(now);
        osc.stop(now + 1.1);
        osc2.stop(now + 1.1);
      }
    } catch {
      // Autoplay blocked or Web Audio unavailable
    }
  };

  playBurst();
  timer = setInterval(playBurst, kind === 'incoming' ? 2300 : 3200);

  return () => {
    stopped = true;
    if (timer) clearInterval(timer);
  };
}

export async function showSystemCallNotification(options: {
  callId: string;
  callType: 'audio' | 'video';
  conversationId: string;
  callerId: string;
  callerName: string;
  title: string;
  icon?: string;
  isGroup?: boolean;
  onClick?: () => void;
}): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const typeLabel = options.callType === 'video' ? 'video' : 'voice';
  const body = options.isGroup
    ? `Incoming group ${typeLabel} call — tap to answer`
    : `Incoming ${typeLabel} call — tap to answer`;
  const tag = `gvone_call_${options.callId}`;
  const iconUrl = options.icon || './pwa-192x192.png';

  const swOptions = {
    body,
    tag,
    icon: iconUrl,
    badge: './pwa-192x192.png',
    renotify: true,
    requireInteraction: true,
    silent: false,
    vibrate: [400, 200, 400, 200, 400],
    actions: [
      { action: 'answer', title: options.callType === 'video' ? 'Answer Video' : 'Answer' },
      { action: 'decline', title: 'Decline' },
    ],
    data: {
      kind: 'call',
      callId: options.callId,
      callType: options.callType,
      callerId: options.callerId,
      callerName: options.callerName,
      isGroup: Boolean(options.isGroup),
      conversationId: options.conversationId,
    },
  } as NotificationOptions;

  if ('serviceWorker' in navigator) {
    try {
      const reg =
        (await navigator.serviceWorker.getRegistration()) ||
        (await Promise.race<ServiceWorkerRegistration | undefined>([
          navigator.serviceWorker.ready,
          new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 1500)),
        ]));
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(options.title, swOptions);
        return true;
      }
    } catch {
      // Fall through to standard Notification constructor
    }
  }

  try {
    const notification = new Notification(options.title, {
      body,
      tag,
      icon: iconUrl,
      badge: './pwa-192x192.png',
      requireInteraction: true,
      silent: false,
    });
    notification.onclick = () => {
      try {
        window.focus();
      } catch {
        // Ignore
      }
      options.onClick?.();
      notification.close();
    };
    return true;
  } catch {
    return false;
  }
}

export async function closeSystemCallNotification(callId: string): Promise<void> {
  if (!callId || typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg || typeof reg.getNotifications !== 'function') return;
    const list = await reg.getNotifications({ tag: `gvone_call_${callId}` });
    for (const n of list) {
      n.close();
    }
  } catch {
    // Ignore
  }
}

export async function showMissedCallSystemNotification(options: {
  callId: string;
  callType: 'audio' | 'video';
  conversationId: string;
  callerName: string;
  title: string;
  icon?: string;
  onClick?: () => void;
}): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;
  const typeLabel = options.callType === 'video' ? 'video' : 'voice';
  const body = `Missed ${typeLabel} call from ${options.callerName}`;
  const tag = `gvone_call_${options.callId}`;
  const iconUrl = options.icon || './pwa-192x192.png';

  const swOptions = {
    body,
    tag,
    icon: iconUrl,
    badge: './pwa-192x192.png',
    renotify: true,
    silent: false,
    vibrate: [180, 90, 180],
    actions: [{ action: 'callback', title: 'Call back' }],
    data: {
      kind: 'missed_call',
      callId: options.callId,
      callType: options.callType,
      callerName: options.callerName,
      conversationId: options.conversationId,
    },
  } as NotificationOptions;

  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(options.title, swOptions);
        return true;
      }
    } catch {
      // Fall through
    }
  }

  try {
    const notification = new Notification(options.title, {
      body,
      tag,
      icon: iconUrl,
      badge: './pwa-192x192.png',
      silent: false,
    });
    notification.onclick = () => {
      try {
        window.focus();
      } catch {
        // Ignore
      }
      options.onClick?.();
      notification.close();
    };
    return true;
  } catch {
    return false;
  }
}

export function isConversationMuted(conv: ChatConversation | undefined, userId: string): boolean {
  if (!conv) return false;
  return Array.isArray(conv.mutedBy) && conv.mutedBy.includes(userId);
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function getReadyServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const existing = await navigator.serviceWorker.getRegistration();
    if (existing) return existing;
    const ready = await Promise.race<ServiceWorkerRegistration | null>([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
    ]);
    return ready;
  } catch {
    return null;
  }
}

export async function syncPushSubscription(userId: string): Promise<boolean> {
  if (!userId) return false;
  if (typeof window === 'undefined' || !('Notification' in window) || !('PushManager' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') return false;

  try {
    const reg = await getReadyServiceWorker();
    if (!reg || !reg.pushManager) return false;

    const keyRes = await fetch('./api/push/public-key');
    if (!keyRes.ok) return false;
    const keyData = (await keyRes.json()) as { publicKey?: string };
    if (!keyData?.publicKey) return false;

    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const appServerKey = urlBase64ToUint8Array(keyData.publicKey);
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appServerKey.buffer as ArrayBuffer,
      });
    }

    const res = await fetch('./api/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId,
        subscription: sub.toJSON(),
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function unsubscribePushDevice(userId: string): Promise<void> {
  if (!userId) return;
  try {
    const reg = await getReadyServiceWorker();
    if (!reg || !reg.pushManager) return;
    const sub = await reg.pushManager.getSubscription();
    if (!sub) return;
    await fetch('./api/push/unsubscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, endpoint: sub.endpoint }),
    }).catch(() => {});
  } catch {
    // Ignore
  }
}

export async function sendServerTestPush(userId: string, body?: string): Promise<boolean> {
  if (!userId) return false;
  try {
    const res = await fetch('./api/push/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId,
        title: 'Gvone Chat',
        body: body || 'Background push alerts are working even when your screen is off.',
      }),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { sent?: number };
    return Boolean(data?.sent && data.sent > 0);
  } catch {
    return false;
  }
}

export function notifyRecipientsViaServerPush(input: {
  senderId: string;
  recipientIds: string[];
  conversationId: string;
  messageId?: string;
  title: string;
  body: string;
  icon?: string;
}): void {
  if (!input.senderId || !input.conversationId || input.recipientIds.length === 0) return;
  fetch('./api/push/notify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  }).catch(() => {});
}

export async function notifyCallTargetsViaServerPush(input: {
  callerId: string;
  callId: string;
  conversationId: string;
  callType: 'audio' | 'video';
  callerName: string;
  callerAvatarUrl?: string;
  conversationTitle: string;
  isGroup: boolean;
  targetUserIds: string[];
}): Promise<{ sent: number; pushTargets: string[] }> {
  if (!input.callerId || !input.callId || input.targetUserIds.length === 0) {
    return { sent: 0, pushTargets: [] };
  }
  try {
    const res = await fetch('./api/push/call-alert', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (!res.ok) return { sent: 0, pushTargets: [] };
    const data = (await res.json()) as { sent?: number; pushTargets?: string[] };
    return {
      sent: Number(data?.sent || 0),
      pushTargets: Array.isArray(data?.pushTargets) ? data.pushTargets : [],
    };
  } catch {
    return { sent: 0, pushTargets: [] };
  }
}
