import type {
  ChatConversation,
  ChatMessage,
  ChatUser,
  MessageAttachment,
  ProfilePost,
  RealtimeCallbacks,
  ScheduledMessage,
  UserStatus,
} from '../types/chat';
import type { AuthBootstrapResult, ChatAdapter, SendMessageInput } from './chatAdapter';

const SESSION_KEY = 'relay_local_ws_user_v1';

interface StoredLocalCred {
  email?: string;
  phone?: string;
  name: string;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

export function createLocalWsAdapter(): ChatAdapter {
  let socket: WebSocket | null = null;
  let callbacks: RealtimeCallbacks | null = null;
  let activeCred: StoredLocalCred | null = null;
  let shouldReconnect = false;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let pingTimer: ReturnType<typeof setInterval> | null = null;
  let pendingQueue: string[] = [];
  let pendingAuth: {
    resolve: (res: AuthBootstrapResult) => void;
    reject: (err: Error) => void;
  } | null = null;
  const pendingRequests = new Map<string, (type: string, payload: any) => void>();

  function getWsUrl(): string {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  }

  function flushQueue() {
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    while (pendingQueue.length > 0) {
      const item = pendingQueue.shift();
      if (item) socket.send(item);
    }
  }

  function sendPacket(type: string, payload: Record<string, any> = {}, requestId?: string) {
    const packet = JSON.stringify({ type, requestId, payload });
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(packet);
    } else {
      pendingQueue.push(packet);
    }
  }

  function connectSocket(): Promise<WebSocket> {
    if (socket && socket.readyState === WebSocket.OPEN) {
      return Promise.resolve(socket);
    }
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(getWsUrl());
      socket = ws;

      ws.onopen = () => {
        callbacks?.onConnectionChange(true);
        if (pingTimer) clearInterval(pingTimer);
        pingTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25000);

        if (activeCred && !pendingAuth) {
          ws.send(
            JSON.stringify({
              type: activeCred.phone ? 'auth:phone' : 'auth:register',
              payload: { email: activeCred.email || '', phone: activeCred.phone || '', name: activeCred.name },
            })
          );
        }
        flushQueue();
        resolve(ws);
      };

      ws.onerror = () => {
        if (ws.readyState !== WebSocket.OPEN) {
          reject(new Error('Could not connect to Gvone WebSocket server.'));
        }
      };

      ws.onclose = () => {
        callbacks?.onConnectionChange(false);
        if (pingTimer) {
          clearInterval(pingTimer);
          pingTimer = null;
        }
        if (shouldReconnect && activeCred) {
          if (reconnectTimer) clearTimeout(reconnectTimer);
          reconnectTimer = setTimeout(() => {
            connectSocket().catch(() => {});
          }, 1500);
        }
      };

      ws.onmessage = (ev) => {
        let msg: { type: string; requestId?: string; payload?: any };
        try {
          msg = JSON.parse(String(ev.data));
        } catch {
          return;
        }

        if (msg.type === 'pong') return;

        if (msg.requestId && pendingRequests.has(msg.requestId)) {
          const handler = pendingRequests.get(msg.requestId)!;
          pendingRequests.delete(msg.requestId);
          handler(msg.type, msg.payload);
        }

        if (msg.type === 'auth:ready' && pendingAuth) {
          const auth = pendingAuth;
          pendingAuth = null;
          auth.resolve(msg.payload as AuthBootstrapResult);
          return;
        }

        if (msg.type === 'error' && pendingAuth) {
          const auth = pendingAuth;
          pendingAuth = null;
          auth.reject(new Error(msg.payload?.message || 'Authentication failed.'));
          return;
        }

        if (msg.type === 'profile:updated' && msg.payload) {
          callbacks?.onProfileUpsert(msg.payload as ChatUser);
        } else if (msg.type === 'conversation:upserted' && msg.payload) {
          callbacks?.onConversationUpsert(msg.payload as ChatConversation);
        } else if (msg.type === 'conversation:cleared' && msg.payload) {
          callbacks?.onConversationCleared(msg.payload.conversationId, msg.payload.conversation);
        } else if (msg.type === 'message:created' && msg.payload) {
          callbacks?.onMessageCreate(msg.payload as ChatMessage);
        } else if (msg.type === 'message:updated' && msg.payload) {
          callbacks?.onMessageUpdate(msg.payload as ChatMessage);
        } else if (msg.type === 'messages:read' && msg.payload) {
          callbacks?.onMessagesRead(msg.payload.conversationId, msg.payload.userId, msg.payload.messageIds || []);
        } else if (msg.type === 'typing:update' && msg.payload) {
          callbacks?.onTypingUpdate(
            msg.payload.conversationId,
            msg.payload.userId,
            msg.payload.userName,
            Boolean(msg.payload.isTyping)
          );
        } else if (msg.type === 'post:upserted' && msg.payload) {
          callbacks?.onProfilePostUpsert?.(msg.payload as ProfilePost);
        } else if (msg.type === 'post:deleted' && msg.payload?.postId) {
          callbacks?.onProfilePostDelete?.(String(msg.payload.postId));
        } else if (msg.type === 'status:upserted' && msg.payload) {
          callbacks?.onStatusUpsert?.(msg.payload as UserStatus);
        } else if (msg.type === 'status:deleted' && msg.payload?.statusId) {
          callbacks?.onStatusDelete?.(String(msg.payload.statusId));
        } else if (msg.type === 'scheduled:upserted' && msg.payload) {
          callbacks?.onScheduledUpsert?.(msg.payload as ScheduledMessage);
        } else if (msg.type === 'scheduled:deleted' && msg.payload?.scheduledId) {
          callbacks?.onScheduledDelete?.(String(msg.payload.scheduledId));
        }
      };
    });
  }

  async function request<T>(type: string, payload: Record<string, any>): Promise<T> {
    await connectSocket();
    const requestId = crypto.randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pendingRequests.delete(requestId);
        reject(new Error('Request timed out.'));
      }, 10000);
      pendingRequests.set(requestId, (resType, resPayload) => {
        clearTimeout(timer);
        if (resType === 'error') reject(new Error(resPayload?.message || 'Server error.'));
        else resolve(resPayload as T);
      });
      sendPacket(type, payload, requestId);
    });
  }

  async function authenticate(
    mode: 'auth:phone' | 'auth:login' | 'auth:register',
    cred: { email?: string; phone?: string; name?: string }
  ): Promise<AuthBootstrapResult> {
    shouldReconnect = true;
    await connectSocket();
    const result = await new Promise<AuthBootstrapResult>((resolve, reject) => {
      pendingAuth = { resolve, reject };
      sendPacket(mode, {
        email: cred.email?.trim().toLowerCase() || '',
        phone: cred.phone?.replace(/[^\d+]/g, '') || '',
        name: cred.name?.trim() || '',
      });
    });
    activeCred = {
      email: result.user.email || undefined,
      phone: result.user.phone || undefined,
      name: result.user.name,
    };
    localStorage.setItem(SESSION_KEY, JSON.stringify(activeCred));
    return result;
  }

  return {
    mode: 'local',

    async restoreSession() {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      let parsed: StoredLocalCred;
      try {
        parsed = JSON.parse(raw) as StoredLocalCred;
      } catch {
        return null;
      }
      if (parsed.phone) {
        return await authenticate('auth:phone', { phone: parsed.phone, name: parsed.name });
      }
      if (!parsed.email) return null;
      return await authenticate('auth:register', { email: parsed.email, name: parsed.name });
    },

    async requestPhoneOtp() {
      throw new Error('SMS OTP is only used in Appwrite Cloud mode.');
    },

    async verifyPhoneOtp() {
      throw new Error('SMS OTP is only used in Appwrite Cloud mode.');
    },

    async signInWithPhone(phone, name) {
      return authenticate('auth:phone', { phone, name });
    },

    async signIn(email) {
      return authenticate('auth:login', { email });
    },

    async signUp(name, email) {
      return authenticate('auth:register', { email, name });
    },

    async signOut() {
      shouldReconnect = false;
      activeCred = null;
      localStorage.removeItem(SESSION_KEY);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pingTimer) clearInterval(pingTimer);
      if (socket) {
        const ws = socket;
        socket = null;
        ws.onopen = null;
        ws.onerror = null;
        ws.onclose = null;
        ws.onmessage = null;
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close();
        }
      }
    },

    async updateProfile(name, about) {
      const updated = await request<ChatUser>('profile:update', { name, about });
      activeCred = {
        email: updated.email || undefined,
        phone: updated.phone || undefined,
        name: updated.name,
      };
      localStorage.setItem(SESSION_KEY, JSON.stringify(activeCred));
      return updated;
    },

    async ensureDirectConversation(targetUserId) {
      return request<ChatConversation>('conversation:direct', { targetUserId });
    },

    async createGroupConversation(title, description, participantIds) {
      return request<ChatConversation>('conversation:group', { title, description, participantIds });
    },

    async createThreadConversation(parentConversationId, title, starterMessage) {
      return request<ChatConversation>('conversation:thread', {
        parentConversationId,
        title,
        starterMessage: starterMessage || '',
      });
    },

    async createRssConversation(title, feedUrl, participantIds) {
      return request<ChatConversation>('conversation:rss', {
        title,
        feedUrl,
        participantIds,
      });
    },

    async createBotConversation(title, configJson, participantIds) {
      return request<ChatConversation>('conversation:bot', {
        title,
        configJson,
        participantIds,
      });
    },

    async toggleConversationPref(conversationId, field, active) {
      sendPacket('conversation:pref', { conversationId, field, active });
    },

    async clearConversation(conversationId) {
      sendPacket('conversation:clear', { conversationId });
    },

    async sendMessage(input: SendMessageInput) {
      return request<ChatMessage>('message:send', {
        id: input.id,
        conversationId: input.conversationId,
        text: input.text,
        type: input.type,
        attachment: input.attachment,
        replyToId: input.replyToId,
        replyPreview: input.replyPreview,
        replySenderName: input.replySenderName,
        deleteAfterViewing: input.deleteAfterViewing,
        forwarded: input.forwarded,
        forwardedFromName: input.forwardedFromName,
      });
    },

    async editMessage(messageId, text) {
      sendPacket('message:edit', { messageId, text });
    },

    async deleteMessage(messageId) {
      sendPacket('message:delete', { messageId });
    },

    async toggleReaction(messageId, emoji) {
      sendPacket('message:react', { messageId, emoji });
    },

    async toggleStar(messageId) {
      sendPacket('message:star', { messageId });
    },

    async togglePinMessage(messageId) {
      sendPacket('message:pin', { messageId });
    },

    async votePoll(messageId, optionId) {
      sendPacket('message:poll-vote', { messageId, optionId });
    },

    async closePoll(messageId) {
      sendPacket('message:poll-close', { messageId });
    },

    async listScheduledMessages() {
      const res = await request<{ scheduledMessages: ScheduledMessage[] }>('scheduled:list', {});
      return res.scheduledMessages || [];
    },

    async createScheduledMessage(input) {
      return request<ScheduledMessage>('scheduled:create', input);
    },

    async cancelScheduledMessage(scheduledId) {
      await request<{ ok: boolean }>('scheduled:cancel', { scheduledId });
    },

    async sendScheduledNow(scheduledId) {
      return request<ChatMessage | null>('scheduled:send-now', { scheduledId });
    },

    async markConversationRead(conversationId) {
      sendPacket('conversation:read', { conversationId });
    },

    async recordSnapView(messageId, action) {
      return request<ChatMessage | null>('message:snap-view', { messageId, action });
    },

    async expireViewedMessages(conversationId, messageIds) {
      sendPacket('message:expire', { conversationId, messageIds });
    },

    async sendTyping(conversationId, isTyping) {
      sendPacket('typing:update', { conversationId, isTyping });
    },

    async uploadAttachment(file, duration): Promise<MessageAttachment> {
      const dataBase64 = await fileToBase64(file);
      const res = await fetch('/api/uploads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: file.name,
          mimeType: file.type,
          dataBase64,
          duration,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Upload failed.');
      }
      return res.json();
    },

    async listProfilePosts() {
      const res = await request<{ posts: ProfilePost[] }>('post:list', {});
      return res.posts || [];
    },

    async createProfilePost(caption, file) {
      let media: MessageAttachment | undefined;
      if (file) {
        const dataBase64 = await fileToBase64(file);
        const res = await fetch('/api/uploads', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: file.name, mimeType: file.type, dataBase64 }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || 'Upload failed.');
        }
        media = await res.json();
      }
      return request<ProfilePost>('post:create', { caption, media });
    },

    async toggleLikeProfilePost(postId) {
      return request<ProfilePost | null>('post:like', { postId });
    },

    async deleteProfilePost(postId) {
      await request<{ ok: boolean }>('post:delete', { postId });
    },

    async listStatuses() {
      const res = await request<{ statuses: UserStatus[] }>('status:list', {});
      return res.statuses || [];
    },

    async createStatus({ caption, file, bgColor = 'obsidian' }) {
      let media: MessageAttachment | undefined;
      if (file) {
        const dataBase64 = await fileToBase64(file);
        const res = await fetch('/api/uploads', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: file.name, mimeType: file.type, dataBase64 }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || 'Upload failed.');
        }
        media = await res.json();
      }
      return request<UserStatus>('status:create', { caption, media, bgColor });
    },

    async markStatusViewed(statusId) {
      return request<UserStatus | null>('status:view', { statusId });
    },

    async toggleLikeStatus(statusId) {
      return request<UserStatus | null>('status:like', { statusId });
    },

    async deleteStatus(statusId) {
      await request<{ ok: boolean }>('status:delete', { statusId });
    },

    subscribe(cbs) {
      callbacks = cbs;
      if (socket && socket.readyState === WebSocket.OPEN) {
        cbs.onConnectionChange(true);
      }
      return () => {
        callbacks = null;
      };
    },

    disconnect() {
      shouldReconnect = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pingTimer) clearInterval(pingTimer);
      if (socket) {
        const ws = socket;
        socket = null;
        ws.onopen = null;
        ws.onerror = null;
        ws.onclose = null;
        ws.onmessage = null;
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close();
        }
      }
    },
  };
}
