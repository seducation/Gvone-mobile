export type CallSignalMessage =
  | { type: 'call:registered'; payload: { ok: boolean; userId: string } }
  | {
      type: 'call:invited';
      payload: {
        ok: boolean;
        callId: string;
        onlineTargets: string[];
        pushCapableTargets?: string[];
        pushPending?: boolean;
      };
    }
  | {
      type: 'call:alert-status';
      payload: {
        callId: string;
        onlineTargets: string[];
        pushSentCount: number;
        pushTargets: string[];
      };
    }
  | {
      type: 'call:incoming';
      payload: {
        callId: string;
        conversationId: string;
        callType: 'audio' | 'video';
        callerId: string;
        callerName: string;
        callerAvatarUrl?: string;
        conversationTitle: string;
        isGroup: boolean;
        participantIds: string[];
        createdAt?: string;
        replayed?: boolean;
      };
    }
  | {
      type: 'call:ringing';
      payload: {
        callId: string;
        userId: string;
        userName: string;
      };
    }
  | {
      type: 'call:accepted';
      payload: {
        callId: string;
        userId: string;
        userName: string;
        userAvatarUrl?: string;
        activeUserIds: string[];
        existingPeerIds: string[];
        connectedAt?: string;
      };
    }
  | {
      type: 'call:rejected';
      payload: {
        callId: string;
        userId: string;
        userName: string;
        reason: 'declined' | 'busy';
      };
    }
  | {
      type: 'call:offer';
      payload: {
        callId: string;
        fromUserId: string;
        sdp: RTCSessionDescriptionInit;
      };
    }
  | {
      type: 'call:answer';
      payload: {
        callId: string;
        fromUserId: string;
        sdp: RTCSessionDescriptionInit;
      };
    }
  | {
      type: 'call:ice-candidate';
      payload: {
        callId: string;
        fromUserId: string;
        candidate: RTCIceCandidateInit;
      };
    }
  | {
      type: 'call:media-state';
      payload: {
        callId: string;
        userId: string;
        audioMuted: boolean;
        videoEnabled: boolean;
        screenSharing: boolean;
      };
    }
  | {
      type: 'call:peer-left';
      payload: {
        callId: string;
        userId: string;
        activeUserIds: string[];
      };
    }
  | {
      type: 'call:ended';
      payload: {
        callId: string;
        endedBy?: string;
        reason?: 'ended' | 'missed' | 'canceled' | 'declined' | 'busy';
        durationSeconds?: number;
      };
    };

export class CallSignalingClient {
  private ws: WebSocket | null = null;
  private userId: string | null = null;
  private shouldReconnect = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private queue: string[] = [];
  private listeners = new Set<(msg: CallSignalMessage) => void>();
  private connectPromise: Promise<void> | null = null;
  private lifecycleBound = false;
  private httpPollTimer: ReturnType<typeof setInterval> | null = null;
  private httpCursor = 0;
  private httpPollingInFlight = false;

  private readonly handleWake = () => {
    if (!this.shouldReconnect || !this.userId) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (!this.ws || this.ws.readyState === WebSocket.CLOSED || this.ws.readyState === WebSocket.CLOSING) {
      this.openSocket();
      this.startHttpPolling();
    } else if (this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify({ type: 'ping' }));
      } catch {
        this.openSocket();
        this.startHttpPolling();
      }
    }
  };

  private bindLifecycle() {
    if (this.lifecycleBound || typeof window === 'undefined') return;
    this.lifecycleBound = true;
    window.addEventListener('online', this.handleWake);
    window.addEventListener('focus', this.handleWake);
    document.addEventListener('visibilitychange', this.handleWake);
  }

  private unbindLifecycle() {
    if (!this.lifecycleBound || typeof window === 'undefined') return;
    this.lifecycleBound = false;
    window.removeEventListener('online', this.handleWake);
    window.removeEventListener('focus', this.handleWake);
    document.removeEventListener('visibilitychange', this.handleWake);
  }

  public isConnected(): boolean {
    return Boolean(this.ws && this.ws.readyState === WebSocket.OPEN);
  }

  private getWsUrl(): string {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  }

  private dispatchIncoming(msg: CallSignalMessage) {
    for (const listener of this.listeners) {
      listener(msg);
    }
  }

  private async pollHttpSignalsOnce(): Promise<void> {
    if (!this.shouldReconnect || !this.userId || this.httpPollingInFlight) return;
    this.httpPollingInFlight = true;
    try {
      const url = `/api/calls/signals?userId=${encodeURIComponent(this.userId)}&since=${this.httpCursor}`;
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as { cursor?: number; signals?: CallSignalMessage[] };
      if (typeof data.cursor === 'number' && data.cursor > this.httpCursor) {
        this.httpCursor = data.cursor;
      }
      if (Array.isArray(data.signals)) {
        for (const sig of data.signals) {
          if (sig && typeof sig.type === 'string' && sig.type.startsWith('call:')) {
            this.dispatchIncoming(sig);
          }
        }
      }
    } catch {
      // Best-effort HTTP signaling fallback
    } finally {
      this.httpPollingInFlight = false;
    }
  }

  private startHttpPolling(): void {
    if (this.httpPollTimer || !this.shouldReconnect || !this.userId) return;
    this.pollHttpSignalsOnce().catch(() => {});
    this.httpPollTimer = setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.stopHttpPolling();
        return;
      }
      this.pollHttpSignalsOnce().catch(() => {});
    }, 1200);
  }

  private stopHttpPolling(): void {
    if (this.httpPollTimer) {
      clearInterval(this.httpPollTimer);
      this.httpPollTimer = null;
    }
  }

  private sendViaHttp(
    type: string,
    payload: Record<string, unknown>,
    opts?: { targetUserIds?: string[]; toUserId?: string }
  ): void {
    if (!this.userId || typeof fetch !== 'function') return;
    fetch('/api/calls/signal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fromUserId: this.userId,
        type,
        toUserId: opts?.toUserId,
        targetUserIds: opts?.targetUserIds,
        payload,
      }),
    }).catch(() => {});
  }

  public onMessage(listener: (msg: CallSignalMessage) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public connect(userId: string): void {
    if (!userId) return;
    this.bindLifecycle();
    if (
      this.userId === userId &&
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }
    this.userId = userId;
    this.shouldReconnect = true;
    this.httpCursor = 0;
    this.openSocket();
  }

  private openSocket(): Promise<void> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      return Promise.resolve();
    }
    if (this.connectPromise) return this.connectPromise;

    this.connectPromise = new Promise((resolve) => {
      let ws: WebSocket;
      try {
        ws = new WebSocket(this.getWsUrl());
      } catch {
        this.connectPromise = null;
        this.startHttpPolling();
        this.scheduleReconnect();
        resolve();
        return;
      }

      this.ws = ws;

      ws.onopen = () => {
        this.connectPromise = null;
        this.stopHttpPolling();
        if (this.userId) {
          ws.send(JSON.stringify({ type: 'call:register', payload: { userId: this.userId } }));
        }
        while (this.queue.length > 0 && ws.readyState === WebSocket.OPEN) {
          const item = this.queue.shift();
          if (item) ws.send(item);
        }
        if (this.pingTimer) clearInterval(this.pingTimer);
        this.pingTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25000);
        resolve();
      };

      ws.onmessage = (ev) => {
        let msg: any;
        try {
          msg = JSON.parse(String(ev.data));
        } catch {
          return;
        }
        if (!msg || typeof msg.type !== 'string' || !msg.type.startsWith('call:')) return;
        this.dispatchIncoming(msg as CallSignalMessage);
      };

      ws.onerror = () => {
        this.connectPromise = null;
        this.startHttpPolling();
        resolve();
      };

      ws.onclose = () => {
        this.connectPromise = null;
        if (this.pingTimer) {
          clearInterval(this.pingTimer);
          this.pingTimer = null;
        }
        if (this.ws === ws) this.ws = null;
        if (this.shouldReconnect && this.userId) {
          this.startHttpPolling();
          this.scheduleReconnect();
        }
        resolve();
      };
    });

    return this.connectPromise;
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer || !this.shouldReconnect || !this.userId) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.shouldReconnect && this.userId) {
        this.openSocket();
      }
    }, 2000);
  }

  public send(
    type: string,
    payload: Record<string, unknown>,
    opts?: { targetUserIds?: string[]; toUserId?: string }
  ): void {
    const packet = JSON.stringify({ type, payload });
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(packet);
      return;
    }
    // Immediate HTTP fallback so signals do not stall when /ws is blocked or reconnecting
    this.sendViaHttp(type, payload, opts);
    this.startHttpPolling();
    if (this.queue.length < 30) {
      this.queue.push(packet);
    }
    if (this.userId) {
      this.openSocket();
    }
  }

  public disconnect(): void {
    this.shouldReconnect = false;
    this.userId = null;
    this.queue = [];
    this.connectPromise = null;
    this.stopHttpPolling();
    this.unbindLifecycle();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.ws) {
      const ws = this.ws;
      this.ws = null;
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        ws.close();
      }
    }
  }
}
