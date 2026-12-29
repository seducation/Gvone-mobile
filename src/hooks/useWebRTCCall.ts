import { useCallback, useEffect, useRef, useState } from 'react';
import { CallSignalingClient, type CallSignalMessage } from '../lib/callSignaling';
import {
  closeSystemCallNotification,
  getNotificationPermission,
  notifyCallTargetsViaServerPush,
  showMissedCallSystemNotification,
  showSystemCallNotification,
  startCallToneLoop,
  startCallVibrationLoop,
  startIncomingCallTitleAlert,
} from '../lib/notifications';
import type {
  CallLogStatus,
  CallPhase,
  CallSignalSummary,
  CallType,
  ChatUser,
  RelayCallSignalEnvelope,
} from '../types/chat';

function buildIceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ];
  const turnUrl = String(import.meta.env?.VITE_TURN_URL || '').trim();
  if (turnUrl) {
    const turnUrls = turnUrl
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean);
    if (turnUrls.length > 0) {
      const turnEntry: RTCIceServer = { urls: turnUrls };
      const username = String(import.meta.env?.VITE_TURN_USERNAME || '').trim();
      const credential = String(import.meta.env?.VITE_TURN_CREDENTIAL || '').trim();
      if (username) turnEntry.username = username;
      if (credential) turnEntry.credential = credential;
      servers.push(turnEntry);
    }
  }
  return servers;
}

const ICE_SERVERS: RTCIceServer[] = buildIceServers();

function toPlainSdp(desc: RTCSessionDescriptionInit | RTCSessionDescription | null | undefined): RTCSessionDescriptionInit {
  if (!desc) return { type: 'offer', sdp: '' };
  return {
    type: desc.type,
    sdp: desc.sdp || '',
  };
}

const RING_TIMEOUT_MS = 45_000;

export interface RemotePeerState {
  userId: string;
  name: string;
  avatarUrl?: string;
  stream: MediaStream | null;
  audioMuted: boolean;
  videoEnabled: boolean;
  screenSharing: boolean;
  connectionState: RTCPeerConnectionState;
}

export interface ActiveCallInfo {
  callId: string;
  conversationId: string;
  callType: CallType;
  isGroup: boolean;
  isCaller: boolean;
  conversationTitle: string;
  remoteLabel: string;
  remoteAvatarUrl?: string;
  callerId?: string;
  callerName?: string;
  targetUserIds: string[];
  onlineTargets?: string[];
  ringingTargets?: string[];
  pushTargets?: string[];
  pushSentCount?: number;
  connectedAt?: number;
}

export interface MissedCallAlertInfo {
  callId: string;
  conversationId: string;
  callType: CallType;
  isGroup: boolean;
  callerId: string;
  callerName: string;
  title: string;
  avatarUrl?: string;
}

export interface StartCallInput {
  conversationId: string;
  conversationTitle: string;
  isGroup: boolean;
  callType: CallType;
  targetUsers: Array<{ id: string; name: string; avatarUrl?: string }>;
}

interface UseWebRTCCallOptions {
  currentUser: ChatUser | null;
  profilesMap: Map<string, ChatUser>;
  onNotify: (msg: string) => void;
  onCallFinished?: (summary: CallSignalSummary) => void;
  onMissedCall?: (missed: MissedCallAlertInfo) => void;
  sendRelaySignal?: (signal: RelayCallSignalEnvelope) => Promise<void>;
  alertsEnabled?: boolean;
  soundEnabled?: boolean;
  desktopEnabled?: boolean;
}

export function useWebRTCCall({
  currentUser,
  profilesMap,
  onNotify,
  onCallFinished,
  onMissedCall,
  sendRelaySignal,
  alertsEnabled = true,
  soundEnabled = true,
  desktopEnabled = true,
}: UseWebRTCCallOptions) {
  const [phase, setPhase] = useState<CallPhase>('idle');
  const [callInfo, setCallInfo] = useState<ActiveCallInfo | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remotePeers, setRemotePeers] = useState<RemotePeerState[]>([]);
  const [audioMuted, setAudioMuted] = useState(false);
  const [videoEnabled, setVideoEnabled] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [minimized, setMinimized] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [callStatusText, setCallStatusText] = useState('');

  const signalingRef = useRef<CallSignalingClient | null>(null);
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const cameraTrackRef = useRef<MediaStreamTrack | null>(null);
  const phaseRef = useRef<CallPhase>('idle');
  const callInfoRef = useRef<ActiveCallInfo | null>(null);
  const audioMutedRef = useRef(false);
  const videoEnabledRef = useRef(false);
  const screenSharingRef = useRef(false);
  const currentUserRef = useRef<ChatUser | null>(currentUser);
  const profilesMapRef = useRef<Map<string, ChatUser>>(profilesMap);
  const onNotifyRef = useRef(onNotify);
  const onCallFinishedRef = useRef(onCallFinished);
  const onMissedCallRef = useRef(onMissedCall);
  const sendRelaySignalRef = useRef(sendRelaySignal);
  const alertsEnabledRef = useRef(alertsEnabled);
  const soundEnabledRef = useRef(soundEnabled);
  const desktopEnabledRef = useRef(desktopEnabled);
  const ringTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopToneRef = useRef<(() => void) | null>(null);
  const stopVibrationRef = useRef<(() => void) | null>(null);
  const stopTitleAlertRef = useRef<(() => void) | null>(null);
  const emittedSummaryIdsRef = useRef<Set<string>>(new Set());
  const pendingCallActionRef = useRef<{ callId: string; action: 'answer' | 'decline' } | null>(null);
  const seenSignalIdsRef = useRef<Set<string>>(new Set());
  const iceBatchBufferRef = useRef<Map<string, { callId: string; toUserId: string; candidates: RTCIceCandidateInit[] }>>(new Map());
  const iceBatchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleSignalRef = useRef<((msg: CallSignalMessage) => Promise<void>) | null>(null);
  const lastIceRestartRef = useRef<Map<string, number>>(new Map());
  const disconnectTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const isRestartingIceRef = useRef<Set<string>>(new Set());
  const iceServersRef = useRef<RTCIceServer[]>(ICE_SERVERS);

  phaseRef.current = phase;
  callInfoRef.current = callInfo;
  audioMutedRef.current = audioMuted;
  videoEnabledRef.current = videoEnabled;
  screenSharingRef.current = screenSharing;
  currentUserRef.current = currentUser;
  profilesMapRef.current = profilesMap;
  onNotifyRef.current = onNotify;
  onCallFinishedRef.current = onCallFinished;
  onMissedCallRef.current = onMissedCall;
  sendRelaySignalRef.current = sendRelaySignal;
  alertsEnabledRef.current = alertsEnabled;
  soundEnabledRef.current = soundEnabled;
  desktopEnabledRef.current = desktopEnabled;

  const makeSignalId = () => {
    try {
      return crypto.randomUUID().replace(/-/g, '').slice(0, 24);
    } catch {
      return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    }
  };

  const flushIceBatchRelay = useCallback(() => {
    if (iceBatchTimerRef.current) {
      clearTimeout(iceBatchTimerRef.current);
      iceBatchTimerRef.current = null;
    }
    const relay = sendRelaySignalRef.current;
    const me = currentUserRef.current;
    if (!relay || !me) {
      iceBatchBufferRef.current.clear();
      return;
    }
    const entries = Array.from(iceBatchBufferRef.current.values());
    iceBatchBufferRef.current.clear();
    for (const entry of entries) {
      if (entry.candidates.length === 0) continue;
      relay({
        signalId: makeSignalId(),
        type: 'call:ice-batch',
        fromUserId: me.id,
        toUserId: entry.toUserId,
        payload: {
          callId: entry.callId,
          fromUserId: me.id,
          candidates: entry.candidates,
        },
      }).catch(() => {});
    }
  }, []);

  const emitSignal = useCallback(
    (
      type: string,
      payload: Record<string, any>,
      opts?: { targetUserIds?: string[]; toUserId?: string; skipRelay?: boolean }
    ) => {
      const info = callInfoRef.current;
      const me = currentUserRef.current;
      const toUserId = opts?.toUserId || (typeof payload.toUserId === 'string' ? payload.toUserId : undefined);
      const targetUserIds =
        opts?.targetUserIds ||
        (Array.isArray(payload.targetUserIds) ? payload.targetUserIds.map(String) : undefined) ||
        (!toUserId && info && me
          ? Array.from(
              new Set([
                ...(info.targetUserIds || []),
                ...(info.callerId && info.callerId !== me.id ? [info.callerId] : []),
              ])
            ).filter((id) => id && id !== me.id)
          : undefined);

      // 1) Local WebSocket signaling with automatic HTTP fallback
      signalingRef.current?.send(type, payload, { toUserId, targetUserIds });

      // 2) Cross-device / Cloud relay (Appwrite Realtime when available)
      if (opts?.skipRelay) return;
      const relay = sendRelaySignalRef.current;
      if (!relay || !me) return;

      if (type === 'call:ice-candidate' && toUserId && payload.candidate) {
        const key = `${String(payload.callId || '')}_${toUserId}`;
        const bucket = iceBatchBufferRef.current.get(key) || {
          callId: String(payload.callId || ''),
          toUserId,
          candidates: [],
        };
        if (bucket.candidates.length < 8) {
          bucket.candidates.push(payload.candidate as RTCIceCandidateInit);
        }
        iceBatchBufferRef.current.set(key, bucket);
        if (bucket.candidates.length >= 6) {
          flushIceBatchRelay();
        } else if (!iceBatchTimerRef.current) {
          iceBatchTimerRef.current = setTimeout(flushIceBatchRelay, 140);
        }
        return;
      }

      if (!toUserId && (!targetUserIds || targetUserIds.length === 0)) return;
      const relayPayload: Record<string, any> = {
        ...payload,
        ...(type === 'call:invite'
          ? { callerId: me.id, participantIds: Array.from(new Set([me.id, ...(targetUserIds || [])])) }
          : {}),
        ...(type === 'call:accept' || type === 'call:reject' || type === 'call:ringing' || type === 'call:media-state'
          ? { userId: me.id }
          : {}),
        ...(type === 'call:offer' || type === 'call:answer' ? { fromUserId: me.id } : {}),
        ...(type === 'call:hangup' ? { endedBy: me.id } : {}),
      };
      relay({
        signalId: makeSignalId(),
        type,
        fromUserId: me.id,
        targetUserIds: toUserId ? undefined : targetUserIds,
        toUserId,
        payload: relayPayload,
      }).catch(() => {
        if ((type === 'call:offer' || type === 'call:answer') && !signalingRef.current?.isConnected()) {
          setCallStatusText('Could not send call setup — check connection.');
          onNotifyRef.current('Could not relay call setup. Check your connection.');
        }
      });
    },
    [flushIceBatchRelay]
  );

  const stopRingTone = useCallback(() => {
    if (stopToneRef.current) {
      stopToneRef.current();
      stopToneRef.current = null;
    }
    if (stopVibrationRef.current) {
      stopVibrationRef.current();
      stopVibrationRef.current = null;
    }
    if (stopTitleAlertRef.current) {
      stopTitleAlertRef.current();
      stopTitleAlertRef.current = null;
    }
    if (ringTimerRef.current) {
      clearTimeout(ringTimerRef.current);
      ringTimerRef.current = null;
    }
  }, []);

  const cleanupMediaAndPeers = useCallback(() => {
    stopRingTone();
    for (const timer of disconnectTimersRef.current.values()) {
      clearTimeout(timer);
    }
    disconnectTimersRef.current.clear();
    lastIceRestartRef.current.clear();
    isRestartingIceRef.current.clear();
    for (const pc of pcsRef.current.values()) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      pc.oniceconnectionstatechange = null;
      pc.close();
    }
    pcsRef.current.clear();
    pendingIceRef.current.clear();

    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    if (cameraTrackRef.current) {
      cameraTrackRef.current.stop();
      cameraTrackRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    setLocalStream(null);
    setRemotePeers([]);
    setAudioMuted(false);
    setVideoEnabled(false);
    setScreenSharing(false);
    setMinimized(false);
    setElapsedSeconds(0);
    setCallStatusText('');
  }, [stopRingTone]);

  const emitSummaryOnce = useCallback(
    (info: ActiveCallInfo, status: CallLogStatus, durationSeconds: number) => {
      if (!info.isCaller) return;
      if (emittedSummaryIdsRef.current.has(info.callId)) return;
      emittedSummaryIdsRef.current.add(info.callId);
      onCallFinishedRef.current?.({
        callId: info.callId,
        conversationId: info.conversationId,
        callType: info.callType,
        isGroup: info.isGroup,
        conversationTitle: info.conversationTitle,
        remoteLabel: info.remoteLabel,
        remoteAvatarUrl: info.remoteAvatarUrl,
        status,
        durationSeconds,
      });
    },
    []
  );

  const resetToIdle = useCallback(
    (info: ActiveCallInfo | null, status?: CallLogStatus, durationSeconds?: number) => {
      if (info?.callId) {
        closeSystemCallNotification(info.callId).catch(() => {});
      }
      cleanupMediaAndPeers();
      if (info && status) {
        emitSummaryOnce(info, status, durationSeconds ?? 0);
      }
      phaseRef.current = 'idle';
      callInfoRef.current = null;
      setPhase('idle');
      setCallInfo(null);
    },
    [cleanupMediaAndPeers, emitSummaryOnce]
  );

  const upsertRemotePeer = useCallback((userId: string, patch: Partial<RemotePeerState>) => {
    const profile = profilesMapRef.current.get(userId);
    setRemotePeers((prev) => {
      const idx = prev.findIndex((p) => p.userId === userId);
      if (idx === -1) {
        return [
          ...prev,
          {
            userId,
            name: patch.name || profile?.name || 'Participant',
            avatarUrl: patch.avatarUrl ?? profile?.avatarUrl,
            stream: patch.stream ?? null,
            audioMuted: patch.audioMuted ?? false,
            videoEnabled: patch.videoEnabled ?? false,
            screenSharing: patch.screenSharing ?? false,
            connectionState: patch.connectionState ?? 'connecting',
          },
        ];
      }
      const next = [...prev];
      next[idx] = { ...next[idx], ...patch };
      return next;
    });
  }, []);

  const broadcastMediaState = useCallback(
    (callId: string, nextAudioMuted: boolean, nextVideoEnabled: boolean, nextScreenSharing: boolean) => {
      emitSignal('call:media-state', {
        callId,
        audioMuted: nextAudioMuted,
        videoEnabled: nextVideoEnabled,
        screenSharing: nextScreenSharing,
      });
    },
    [emitSignal]
  );

  const flushPendingIce = useCallback(async (peerId: string, pc: RTCPeerConnection) => {
    const queued = pendingIceRef.current.get(peerId);
    if (!queued || queued.length === 0) return;
    pendingIceRef.current.delete(peerId);
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Ignore stale ICE candidate
      }
    }
  }, []);

  const markPeerConnected = useCallback(
    (peerId: string) => {
      const pendingDisconnect = disconnectTimersRef.current.get(peerId);
      if (pendingDisconnect) {
        clearTimeout(pendingDisconnect);
        disconnectTimersRef.current.delete(peerId);
      }
      upsertRemotePeer(peerId, { connectionState: 'connected' });
      stopRingTone();
      if (phaseRef.current === 'connecting' || phaseRef.current === 'outgoing') {
        phaseRef.current = 'active';
      }
      setPhase((cur) => (cur === 'connecting' || cur === 'outgoing' ? 'active' : cur));
      setCallInfo((prev) =>
        prev && !prev.connectedAt ? { ...prev, connectedAt: Date.now() } : prev
      );
      setCallStatusText('');
    },
    [stopRingTone, upsertRemotePeer]
  );

  const attemptIceRestart = useCallback(
    async (callId: string, peerId: string) => {
      const info = callInfoRef.current;
      const me = currentUserRef.current;
      if (!info || info.callId !== callId || !me) return;
      const now = Date.now();
      const last = lastIceRestartRef.current.get(peerId) || 0;
      if (now - last < 4000 || isRestartingIceRef.current.has(peerId)) return;
      lastIceRestartRef.current.set(peerId, now);
      isRestartingIceRef.current.add(peerId);
      try {
        const pc = pcsRef.current.get(peerId);
        if (info.isCaller) {
          if (pc && pc.signalingState !== 'closed' && pc.connectionState !== 'closed') {
            if (typeof pc.restartIce === 'function') {
              try {
                pc.restartIce();
              } catch {
                // Ignore if unsupported
              }
            }
            const offer = await pc.createOffer({ iceRestart: true });
            await pc.setLocalDescription(offer);
            emitSignal(
              'call:offer',
              {
                callId,
                toUserId: peerId,
                sdp: toPlainSdp(pc.localDescription || offer),
              },
              { toUserId: peerId }
            );
          }
        } else {
          // Callee requests a fresh offer from the caller
          const targetId = info.callerId || peerId;
          emitSignal(
            'call:accept',
            {
              callId,
              userName: me.name,
              userAvatarUrl: me.avatarUrl || '',
            },
            { targetUserIds: [targetId] }
          );
        }
      } catch {
        // Ignore transient ICE restart failure
      } finally {
        isRestartingIceRef.current.delete(peerId);
      }
    },
    [emitSignal]
  );

  const getOrCreatePeerConnection = useCallback(
    (callId: string, peerId: string, peerName?: string, peerAvatarUrl?: string): RTCPeerConnection => {
      const existing = pcsRef.current.get(peerId);
      if (existing && existing.connectionState !== 'closed' && existing.signalingState !== 'closed') {
        return existing;
      }
      if (existing) {
        existing.onicecandidate = null;
        existing.ontrack = null;
        existing.onconnectionstatechange = null;
        existing.oniceconnectionstatechange = null;
        try {
          existing.close();
        } catch {
          // Ignore close error
        }
        pcsRef.current.delete(peerId);
      }

      const pc = new RTCPeerConnection({
        iceServers: iceServersRef.current,
        iceCandidatePoolSize: 10,
      });
      pcsRef.current.set(peerId, pc);
      upsertRemotePeer(peerId, {
        name: peerName,
        avatarUrl: peerAvatarUrl,
        connectionState: pc.connectionState,
      });

      const stream = localStreamRef.current;
      if (stream) {
        for (const track of stream.getTracks()) {
          pc.addTrack(track, stream);
        }
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate && ev.candidate.candidate) {
          emitSignal(
            'call:ice-candidate',
            {
              callId,
              toUserId: peerId,
              candidate: ev.candidate.toJSON(),
            },
            { toUserId: peerId }
          );
        }
      };

      pc.ontrack = (ev) => {
        const remoteStream = ev.streams[0] || new MediaStream([ev.track]);
        upsertRemotePeer(peerId, {
          stream: remoteStream,
          videoEnabled: remoteStream.getVideoTracks().some((t) => t.enabled && t.readyState === 'live'),
        });
        const onTrackLive = () => {
          if (
            pc.iceConnectionState === 'connected' ||
            pc.iceConnectionState === 'completed' ||
            pc.connectionState === 'connected' ||
            phaseRef.current === 'connecting'
          ) {
            markPeerConnected(peerId);
          }
        };
        if (
          ev.track.readyState === 'live' &&
          !ev.track.muted &&
          (pc.iceConnectionState === 'connected' ||
            pc.iceConnectionState === 'completed' ||
            pc.connectionState === 'connected')
        ) {
          markPeerConnected(peerId);
        } else {
          ev.track.addEventListener('unmute', onTrackLive, { once: true });
        }
      };

      pc.oniceconnectionstatechange = () => {
        const state = pc.iceConnectionState;
        if (state === 'connected' || state === 'completed') {
          markPeerConnected(peerId);
        } else if (state === 'failed') {
          upsertRemotePeer(peerId, { connectionState: 'failed' });
          setCallStatusText('Reconnecting...');
          attemptIceRestart(callId, peerId).catch(() => {});
        } else if (state === 'disconnected') {
          setCallStatusText('Reconnecting...');
          if (!disconnectTimersRef.current.has(peerId)) {
            const t = setTimeout(() => {
              disconnectTimersRef.current.delete(peerId);
              if (
                pc.iceConnectionState === 'disconnected' ||
                pc.iceConnectionState === 'failed'
              ) {
                attemptIceRestart(callId, peerId).catch(() => {});
              }
            }, 3000);
            disconnectTimersRef.current.set(peerId, t);
          }
        }
      };

      pc.onconnectionstatechange = () => {
        upsertRemotePeer(peerId, { connectionState: pc.connectionState });
        if (pc.connectionState === 'connected') {
          markPeerConnected(peerId);
        } else if (pc.connectionState === 'failed') {
          setCallStatusText('Reconnecting...');
          attemptIceRestart(callId, peerId).catch(() => {});
        } else if (pc.connectionState === 'disconnected') {
          setCallStatusText('Reconnecting...');
        }
      };

      return pc;
    },
    [attemptIceRestart, emitSignal, markPeerConnected, upsertRemotePeer]
  );

  const sendOfferToPeer = useCallback(
    async (
      callId: string,
      peerId: string,
      peerName?: string,
      peerAvatarUrl?: string,
      opts?: { iceRestart?: boolean }
    ) => {
      const pc = getOrCreatePeerConnection(callId, peerId, peerName, peerAvatarUrl);
      const offer = await pc.createOffer(opts?.iceRestart ? { iceRestart: true } : undefined);
      await pc.setLocalDescription(offer);
      emitSignal(
        'call:offer',
        {
          callId,
          toUserId: peerId,
          sdp: toPlainSdp(pc.localDescription || offer),
        },
        { toUserId: peerId }
      );
    },
    [emitSignal, getOrCreatePeerConnection]
  );

  const acquireLocalMedia = useCallback(async (callType: CallType): Promise<{ stream: MediaStream; gotVideo: boolean }> => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Your browser does not support camera/microphone access.');
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video:
          callType === 'video'
            ? { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }
            : false,
      });
      if (callType === 'video') {
        cameraTrackRef.current = stream.getVideoTracks()[0] || null;
      }
      return { stream, gotVideo: stream.getVideoTracks().length > 0 };
    } catch (err) {
      if (callType === 'video') {
        const audioStream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: false,
        });
        onNotifyRef.current('Camera unavailable — continuing with voice only.');
        return { stream: audioStream, gotVideo: false };
      }
      throw err;
    }
  }, []);

  useEffect(() => {
    if (phase !== 'active' || !callInfo?.connectedAt) return;
    const tick = () => {
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - (callInfo.connectedAt || Date.now())) / 1000)));
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [phase, callInfo?.connectedAt]);

  useEffect(() => {
    if (!currentUser?.id) {
      signalingRef.current?.disconnect();
      signalingRef.current = null;
      if (phaseRef.current !== 'idle') {
        resetToIdle(null);
      }
      return;
    }

    const client = new CallSignalingClient();
    signalingRef.current = client;

    const handleSignal = async (msg: CallSignalMessage) => {
      const me = currentUserRef.current;
      const curInfo = callInfoRef.current;
      const curPhase = phaseRef.current;

      if (msg.type === 'call:invited') {
        if (curInfo && msg.payload.callId === curInfo.callId) {
          const onlineCount = msg.payload.onlineTargets.length;
          const pushPending = Boolean(msg.payload.pushPending);
          const alreadyRinging = (curInfo.ringingTargets?.length || 0) > 0;
          setCallInfo((prev) =>
            prev
              ? {
                  ...prev,
                  onlineTargets: msg.payload.onlineTargets,
                  pushTargets: msg.payload.pushCapableTargets,
                }
              : prev
          );
          if (!alreadyRinging && curPhase === 'outgoing') {
            if (onlineCount > 0) {
              setCallStatusText(pushPending ? 'Ringing... (alert sent)' : 'Ringing...');
            } else if (pushPending) {
              setCallStatusText('Connecting & sending call alert...');
            } else if (!sendRelaySignalRef.current) {
              setCallStatusText(curInfo.isGroup ? 'No members online' : 'User is offline');
            } else {
              setCallStatusText('Calling...');
            }
          }
        }
        return;
      }

      if (msg.type === 'call:alert-status') {
        if (curInfo && msg.payload.callId === curInfo.callId) {
          const onlineCount = msg.payload.onlineTargets.length;
          const pushSentCount = msg.payload.pushSentCount;
          const alreadyRinging = (curInfo.ringingTargets?.length || 0) > 0;
          setCallInfo((prev) =>
            prev
              ? {
                  ...prev,
                  onlineTargets: msg.payload.onlineTargets,
                  pushTargets: msg.payload.pushTargets,
                  pushSentCount,
                }
              : prev
          );
          if (curPhase === 'outgoing' && !alreadyRinging) {
            if (onlineCount === 0 && pushSentCount > 0) {
              setCallStatusText('Ringing · Call alert sent');
            } else if (onlineCount > 0 && pushSentCount > 0) {
              setCallStatusText('Ringing... · Alert sent');
            } else if (onlineCount === 0 && pushSentCount === 0 && !sendRelaySignalRef.current) {
              setCallStatusText(
                curInfo.isGroup
                  ? 'No members online or reachable'
                  : 'Offline · Notifications not enabled'
              );
            }
          }
        }
        return;
      }

      if (msg.type === 'call:ringing') {
        if (!curInfo || msg.payload.callId !== curInfo.callId || !me) return;
        if (msg.payload.userId === me.id) return;
        setCallInfo((prev) => {
          if (!prev) return prev;
          const nextRinging = Array.from(new Set([...(prev.ringingTargets || []), msg.payload.userId]));
          return { ...prev, ringingTargets: nextRinging };
        });
        if (curPhase === 'outgoing') {
          setCallStatusText('Ringing...');
        }
        return;
      }

      if (msg.type === 'call:incoming') {
        if (!me || msg.payload.callerId === me.id) return;
        // Deduplicate replayed or dual-transport invites for the same call
        if (curInfo?.callId === msg.payload.callId && curPhase !== 'idle') {
          return;
        }
        if (curPhase !== 'idle') {
          emitSignal(
            'call:reject',
            {
              callId: msg.payload.callId,
              userName: me.name,
              reason: 'busy',
            },
            { targetUserIds: [msg.payload.callerId] }
          );
          return;
        }
        const remoteLabel = msg.payload.isGroup
          ? msg.payload.conversationTitle
          : msg.payload.callerName;
        const info: ActiveCallInfo = {
          callId: msg.payload.callId,
          conversationId: msg.payload.conversationId,
          callType: msg.payload.callType,
          isGroup: msg.payload.isGroup,
          isCaller: false,
          conversationTitle: msg.payload.conversationTitle,
          remoteLabel,
          remoteAvatarUrl: msg.payload.callerAvatarUrl,
          callerId: msg.payload.callerId,
          callerName: msg.payload.callerName,
          targetUserIds: (msg.payload.participantIds || []).filter((id) => id !== me.id),
        };
        // Immediately acknowledge to caller that our device is ringing
        emitSignal(
          'call:ringing',
          {
            callId: msg.payload.callId,
            userName: me.name,
          },
          { targetUserIds: [msg.payload.callerId] }
        );
        phaseRef.current = 'incoming';
        callInfoRef.current = info;
        setCallInfo(info);
        setPhase('incoming');
        setMinimized(false);
        setCallStatusText(
          msg.payload.callType === 'video' ? 'Incoming video call' : 'Incoming voice call'
        );
        upsertRemotePeer(msg.payload.callerId, {
          name: msg.payload.callerName,
          avatarUrl: msg.payload.callerAvatarUrl,
        });
        stopRingTone();
        if (alertsEnabledRef.current) {
          if (soundEnabledRef.current) {
            stopToneRef.current = startCallToneLoop('incoming');
          }
          stopVibrationRef.current = startCallVibrationLoop();
          stopTitleAlertRef.current = startIncomingCallTitleAlert(
            remoteLabel,
            msg.payload.callType
          );

          const isHidden =
            typeof document !== 'undefined' &&
            (document.hidden || document.visibilityState !== 'visible');
          if (desktopEnabledRef.current && getNotificationPermission() === 'granted' && (isHidden || !msg.payload.replayed)) {
            showSystemCallNotification({
              callId: msg.payload.callId,
              callType: msg.payload.callType,
              conversationId: msg.payload.conversationId,
              callerId: msg.payload.callerId,
              callerName: msg.payload.callerName,
              title: msg.payload.isGroup
                ? `${msg.payload.conversationTitle} · ${msg.payload.callerName}`
                : msg.payload.callerName,
              icon: msg.payload.callerAvatarUrl || undefined,
              isGroup: msg.payload.isGroup,
              onClick: () => {
                setMinimized(false);
              },
            }).catch(() => {});
          }
        }

        // If user clicked Answer/Decline on an OS push notification while the app was waking up
        const pending = pendingCallActionRef.current;
        if (pending && pending.callId === msg.payload.callId) {
          pendingCallActionRef.current = null;
          setTimeout(() => {
            if (pending.action === 'answer') {
              acceptCallRef.current?.().catch(() => {});
            } else if (pending.action === 'decline') {
              declineCallRef.current?.();
            }
          }, 80);
        }
        return;
      }

      if (msg.type === 'call:accepted') {
        if (!curInfo || msg.payload.callId !== curInfo.callId || !me) return;
        if (msg.payload.userId === me.id) return;
        stopRingTone();
        closeSystemCallNotification(curInfo.callId).catch(() => {});
        phaseRef.current = 'connecting';
        setPhase('connecting');
        setCallStatusText('Establishing call...');
        if (msg.payload.connectedAt) {
          const ts = new Date(msg.payload.connectedAt).getTime();
          if (Number.isFinite(ts)) {
            setCallInfo((prev) => (prev && !prev.connectedAt ? { ...prev, connectedAt: ts } : prev));
          }
        }
        upsertRemotePeer(msg.payload.userId, {
          name: msg.payload.userName,
          avatarUrl: msg.payload.userAvatarUrl,
        });
        const shouldSendOffer = Array.isArray(msg.payload.existingPeerIds)
          ? msg.payload.existingPeerIds.includes(me.id)
          : curInfo.isCaller;
        const existingPc = pcsRef.current.get(msg.payload.userId);
        const needsFreshOffer =
          !existingPc ||
          existingPc.connectionState === 'failed' ||
          existingPc.connectionState === 'closed' ||
          existingPc.iceConnectionState === 'failed' ||
          (existingPc.signalingState === 'stable' && !existingPc.localDescription) ||
          (existingPc.signalingState === 'have-local-offer' && !existingPc.remoteDescription);
        if (shouldSendOffer && needsFreshOffer) {
          const useIceRestart = Boolean(
            existingPc &&
              existingPc.signalingState !== 'closed' &&
              existingPc.connectionState !== 'closed' &&
              existingPc.localDescription
          );
          try {
            await sendOfferToPeer(
              curInfo.callId,
              msg.payload.userId,
              msg.payload.userName,
              msg.payload.userAvatarUrl,
              useIceRestart ? { iceRestart: true } : undefined
            );
            broadcastMediaState(
              curInfo.callId,
              audioMutedRef.current,
              videoEnabledRef.current,
              screenSharingRef.current
            );
          } catch {
            onNotifyRef.current('Failed to negotiate WebRTC call.');
          }
        }
        return;
      }

      if (msg.type === 'call:rejected') {
        if (!curInfo || msg.payload.callId !== curInfo.callId) return;
        const label = msg.payload.userName || curInfo.remoteLabel;
        if (msg.payload.reason === 'busy') {
          onNotifyRef.current(`${label} is on another call.`);
        } else {
          onNotifyRef.current(`${label} declined the call.`);
        }
        if (!curInfo.isGroup && curPhase === 'outgoing') {
          resetToIdle(curInfo, 'declined', 0);
        }
        return;
      }

      if (msg.type === 'call:offer') {
        if (!curInfo || msg.payload.callId !== curInfo.callId || !msg.payload.sdp) return;
        try {
          const pc = getOrCreatePeerConnection(curInfo.callId, msg.payload.fromUserId);
          // Avoid glare deadlock if a previous local offer is still pending
          if (pc.signalingState !== 'stable') {
            try {
              await pc.setLocalDescription({ type: 'rollback' });
            } catch {
              // Browser may not require or support rollback in this state
            }
          }
          await pc.setRemoteDescription(new RTCSessionDescription(msg.payload.sdp));
          await flushPendingIce(msg.payload.fromUserId, pc);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          setCallStatusText('Connecting audio/video...');
          emitSignal(
            'call:answer',
            {
              callId: curInfo.callId,
              toUserId: msg.payload.fromUserId,
              sdp: toPlainSdp(pc.localDescription || answer),
            },
            { toUserId: msg.payload.fromUserId }
          );
          broadcastMediaState(
            curInfo.callId,
            audioMutedRef.current,
            videoEnabledRef.current,
            screenSharingRef.current
          );
        } catch {
          setCallStatusText('Failed to answer call handshake.');
          onNotifyRef.current('Failed to answer WebRTC offer.');
        }
        return;
      }

      if (msg.type === 'call:answer') {
        if (!curInfo || msg.payload.callId !== curInfo.callId || !msg.payload.sdp) return;
        const pc = pcsRef.current.get(msg.payload.fromUserId);
        if (!pc || pc.signalingState !== 'have-local-offer') return;
        try {
          setCallStatusText('Connecting audio/video...');
          await pc.setRemoteDescription(new RTCSessionDescription(msg.payload.sdp));
          await flushPendingIce(msg.payload.fromUserId, pc);
        } catch {
          // Ignore stale answer
        }
        return;
      }

      if (msg.type === 'call:ice-candidate') {
        if (!curInfo || msg.payload.callId !== curInfo.callId) return;
        const cand = msg.payload.candidate;
        if (!cand || typeof cand !== 'object' || cand.candidate === undefined) return;
        const pc = pcsRef.current.get(msg.payload.fromUserId);
        if (pc && pc.remoteDescription) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(cand));
          } catch {
            // Ignore candidate mismatch
          }
        } else {
          const list = pendingIceRef.current.get(msg.payload.fromUserId) || [];
          list.push(cand);
          pendingIceRef.current.set(msg.payload.fromUserId, list);
        }
        return;
      }

      if (msg.type === 'call:media-state') {
        if (!curInfo || msg.payload.callId !== curInfo.callId) return;
        upsertRemotePeer(msg.payload.userId, {
          audioMuted: msg.payload.audioMuted,
          videoEnabled: msg.payload.videoEnabled,
          screenSharing: msg.payload.screenSharing,
        });
        return;
      }

      if (msg.type === 'call:peer-left') {
        if (!curInfo || msg.payload.callId !== curInfo.callId) return;
        const pc = pcsRef.current.get(msg.payload.userId);
        if (pc) {
          pc.close();
          pcsRef.current.delete(msg.payload.userId);
        }
        pendingIceRef.current.delete(msg.payload.userId);
        setRemotePeers((prev) => prev.filter((p) => p.userId !== msg.payload.userId));
        return;
      }

      if (msg.type === 'call:ended') {
        if (!curInfo || msg.payload.callId !== curInfo.callId) return;
        // Ignore spurious local WS missing-session replies when cross-device relay is active
        if (
          !msg.payload.endedBy &&
          msg.payload.reason === 'ended' &&
          !msg.payload.durationSeconds &&
          curPhase === 'connecting' &&
          Boolean(sendRelaySignalRef.current)
        ) {
          return;
        }
        const dur = msg.payload.durationSeconds || 0;
        let status: CallLogStatus = 'completed';
        if (msg.payload.reason === 'missed') status = 'missed';
        else if (msg.payload.reason === 'declined' || msg.payload.reason === 'busy') status = 'declined';
        else if (msg.payload.reason === 'canceled') status = 'canceled';
        else if (dur === 0 && !curInfo.connectedAt) status = 'canceled';

        if (curPhase === 'incoming' && !curInfo.isCaller && (status === 'missed' || status === 'canceled')) {
          const callerName = curInfo.callerName || curInfo.remoteLabel;
          const missedInfo: MissedCallAlertInfo = {
            callId: curInfo.callId,
            conversationId: curInfo.conversationId,
            callType: curInfo.callType,
            isGroup: curInfo.isGroup,
            callerId: curInfo.callerId || '',
            callerName,
            title: curInfo.isGroup ? curInfo.conversationTitle : callerName,
            avatarUrl: curInfo.remoteAvatarUrl,
          };
          onMissedCallRef.current?.(missedInfo);
          const isHidden =
            typeof document !== 'undefined' &&
            (document.hidden || document.visibilityState !== 'visible');
          if (isHidden && alertsEnabledRef.current && desktopEnabledRef.current && getNotificationPermission() === 'granted') {
            showMissedCallSystemNotification({
              callId: missedInfo.callId,
              callType: missedInfo.callType,
              conversationId: missedInfo.conversationId,
              callerName: missedInfo.callerName,
              title: missedInfo.title,
              icon: missedInfo.avatarUrl,
            }).catch(() => {});
          }
        } else if (curPhase === 'active' || curPhase === 'connecting') {
          onNotifyRef.current('Call ended');
        }
        resetToIdle(curInfo, status, dur);
      }
    };

    handleSignalRef.current = handleSignal;
    const unsubscribe = client.onMessage((msg) => {
      handleSignal(msg).catch(() => {});
    });

    client.connect(currentUser.id);

    return () => {
      handleSignalRef.current = null;
      unsubscribe();
      client.disconnect();
      signalingRef.current = null;
    };
  }, [
    currentUser?.id,
    broadcastMediaState,
    emitSignal,
    flushPendingIce,
    getOrCreatePeerConnection,
    resetToIdle,
    sendOfferToPeer,
    stopRingTone,
    upsertRemotePeer,
  ]);

  const handleRelaySignal = useCallback((signal: RelayCallSignalEnvelope) => {
    if (!signal || !signal.type || !signal.signalId) return;
    if (seenSignalIdsRef.current.has(signal.signalId)) return;
    seenSignalIdsRef.current.add(signal.signalId);
    if (seenSignalIdsRef.current.size > 500) {
      const keep = Array.from(seenSignalIdsRef.current).slice(-250);
      seenSignalIdsRef.current.clear();
      for (const id of keep) seenSignalIdsRef.current.add(id);
    }

    const me = currentUserRef.current;
    if (!me || signal.fromUserId === me.id) return;
    const handler = handleSignalRef.current;
    if (!handler) return;

    const p = signal.payload || {};
    if (signal.type === 'call:invite') {
      handler({
        type: 'call:incoming',
        payload: {
          callId: String(p.callId || ''),
          conversationId: String(p.conversationId || ''),
          callType: p.callType === 'video' ? 'video' : 'audio',
          callerId: String(p.callerId || signal.fromUserId),
          callerName: String(p.callerName || 'Caller'),
          callerAvatarUrl: typeof p.callerAvatarUrl === 'string' ? p.callerAvatarUrl : '',
          conversationTitle: String(p.conversationTitle || p.callerName || 'Call'),
          isGroup: Boolean(p.isGroup),
          participantIds: Array.isArray(p.participantIds)
            ? p.participantIds.map(String)
            : Array.from(new Set([signal.fromUserId, ...(signal.targetUserIds || [me.id])])),
          createdAt: signal.createdAt,
          replayed: Boolean(p.replayed),
        },
      }).catch(() => {});
      return;
    }

    if (signal.type === 'call:ringing') {
      handler({
        type: 'call:ringing',
        payload: {
          callId: String(p.callId || ''),
          userId: String(p.userId || signal.fromUserId),
          userName: String(p.userName || 'Participant'),
        },
      }).catch(() => {});
      return;
    }

    if (signal.type === 'call:accept') {
      handler({
        type: 'call:accepted',
        payload: {
          callId: String(p.callId || ''),
          userId: String(p.userId || signal.fromUserId),
          userName: String(p.userName || 'Participant'),
          userAvatarUrl: typeof p.userAvatarUrl === 'string' ? p.userAvatarUrl : '',
          activeUserIds: Array.isArray(p.activeUserIds) ? p.activeUserIds.map(String) : [signal.fromUserId, me.id],
          existingPeerIds: Array.isArray(p.existingPeerIds) ? p.existingPeerIds.map(String) : [me.id],
          connectedAt: typeof p.connectedAt === 'string' ? p.connectedAt : new Date().toISOString(),
        },
      }).catch(() => {});
      return;
    }

    if (signal.type === 'call:reject') {
      handler({
        type: 'call:rejected',
        payload: {
          callId: String(p.callId || ''),
          userId: String(p.userId || signal.fromUserId),
          userName: String(p.userName || 'Participant'),
          reason: p.reason === 'busy' ? 'busy' : 'declined',
        },
      }).catch(() => {});
      return;
    }

    if (signal.type === 'call:hangup' || signal.type === 'call:ended') {
      handler({
        type: 'call:ended',
        payload: {
          callId: String(p.callId || ''),
          endedBy: String(p.endedBy || signal.fromUserId),
          reason: p.reason,
          durationSeconds: typeof p.durationSeconds === 'number' ? p.durationSeconds : 0,
        },
      }).catch(() => {});
      return;
    }

    if (signal.type === 'call:offer' || signal.type === 'call:answer') {
      handler({
        type: signal.type,
        payload: {
          callId: String(p.callId || ''),
          fromUserId: String(p.fromUserId || signal.fromUserId),
          sdp: p.sdp as RTCSessionDescriptionInit,
        },
      }).catch(() => {});
      return;
    }

    if (signal.type === 'call:ice-candidate' && p.candidate) {
      handler({
        type: 'call:ice-candidate',
        payload: {
          callId: String(p.callId || ''),
          fromUserId: String(p.fromUserId || signal.fromUserId),
          candidate: p.candidate as RTCIceCandidateInit,
        },
      }).catch(() => {});
      return;
    }

    if (signal.type === 'call:ice-batch' && Array.isArray(p.candidates)) {
      const candidates = p.candidates;
      (async () => {
        for (const cand of candidates) {
          await handler({
            type: 'call:ice-candidate',
            payload: {
              callId: String(p.callId || ''),
              fromUserId: String(p.fromUserId || signal.fromUserId),
              candidate: cand as RTCIceCandidateInit,
            },
          }).catch(() => {});
        }
      })();
      return;
    }

    if (signal.type === 'call:media-state') {
      handler({
        type: 'call:media-state',
        payload: {
          callId: String(p.callId || ''),
          userId: String(p.userId || signal.fromUserId),
          audioMuted: Boolean(p.audioMuted),
          videoEnabled: Boolean(p.videoEnabled),
          screenSharing: Boolean(p.screenSharing),
        },
      }).catch(() => {});
    }
  }, []);

  const startCall = useCallback(
    async (input: StartCallInput) => {
      const me = currentUserRef.current;
      if (!me) return;
      if (phaseRef.current !== 'idle') {
        onNotifyRef.current('You are already in a call.');
        return;
      }
      const targetUserIds = input.targetUsers.map((u) => u.id).filter((id) => id && id !== me.id);
      if (targetUserIds.length === 0) {
        onNotifyRef.current('No other participants available to call.');
        return;
      }
      let media: { stream: MediaStream; gotVideo: boolean };
      try {
        media = await acquireLocalMedia(input.callType);
      } catch (err) {
        const msg =
          err instanceof Error && err.name === 'NotAllowedError'
            ? 'Microphone permission denied. Allow access in your browser to call.'
            : 'Could not access microphone/camera.';
        onNotifyRef.current(msg);
        return;
      }

      const callId = crypto.randomUUID();
      const firstTarget = input.targetUsers[0];
      const info: ActiveCallInfo = {
        callId,
        conversationId: input.conversationId,
        callType: input.callType,
        isGroup: input.isGroup,
        isCaller: true,
        conversationTitle: input.conversationTitle,
        remoteLabel: input.isGroup ? input.conversationTitle : firstTarget?.name || input.conversationTitle,
        remoteAvatarUrl: input.isGroup ? undefined : firstTarget?.avatarUrl,
        targetUserIds,
      };

      localStreamRef.current = media.stream;
      phaseRef.current = 'outgoing';
      callInfoRef.current = info;
      setLocalStream(media.stream);
      setAudioMuted(false);
      setVideoEnabled(media.gotVideo);
      setScreenSharing(false);
      setFacingMode('user');
      setCallInfo(info);
      setPhase('outgoing');
      setMinimized(false);
      setCallStatusText('Calling...');
      for (const target of input.targetUsers) {
        upsertRemotePeer(target.id, { name: target.name, avatarUrl: target.avatarUrl });
      }

      stopRingTone();
      if (soundEnabledRef.current) {
        stopToneRef.current = startCallToneLoop('outgoing');
      }
      ringTimerRef.current = setTimeout(() => {
        if (phaseRef.current === 'outgoing' && callInfoRef.current?.callId === callId) {
          emitSignal('call:hangup', { callId, reason: 'missed' }, { targetUserIds });
          onNotifyRef.current('No answer');
          resetToIdle(callInfoRef.current, 'missed', 0);
        }
      }, RING_TIMEOUT_MS);

      const invitePayload = {
        callId,
        conversationId: input.conversationId,
        callType: input.callType,
        targetUserIds,
        callerName: me.name,
        callerAvatarUrl: me.avatarUrl || '',
        conversationTitle: input.conversationTitle,
        isGroup: input.isGroup,
      };
      emitSignal('call:invite', invitePayload, { targetUserIds });

      // Always attempt HTTP push call alert in parallel so locked/background/cross-container devices ring
      notifyCallTargetsViaServerPush({
        callerId: me.id,
        ...invitePayload,
      })
        .then(({ sent, pushTargets }) => {
          if (callInfoRef.current?.callId === callId && sent > 0) {
            setCallInfo((prev) =>
              prev ? { ...prev, pushSentCount: Math.max(prev.pushSentCount || 0, sent), pushTargets } : prev
            );
            setCallStatusText((prev) =>
              prev === 'Calling...' ? 'Ringing · Call alert sent' : prev
            );
          }
        })
        .catch(() => {});
    },
    [acquireLocalMedia, emitSignal, resetToIdle, stopRingTone, upsertRemotePeer]
  );

  const acceptCall = useCallback(async () => {
    const me = currentUserRef.current;
    const info = callInfoRef.current;
    if (!me || !info || phaseRef.current !== 'incoming') return;
    stopRingTone();

    let media: { stream: MediaStream; gotVideo: boolean };
    try {
      media = await acquireLocalMedia(info.callType);
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Microphone permission denied. Cannot answer call.'
          : 'Could not access microphone/camera.';
      onNotifyRef.current(msg);
      const rejectTargets = info.callerId ? [info.callerId] : info.targetUserIds;
      emitSignal(
        'call:reject',
        {
          callId: info.callId,
          userName: me.name,
          reason: 'declined',
        },
        rejectTargets.length > 0 ? { targetUserIds: rejectTargets } : undefined
      );
      resetToIdle(info, 'declined', 0);
      return;
    }

    localStreamRef.current = media.stream;
    // Attach tracks if any peer connection was created before media resolved
    for (const pc of pcsRef.current.values()) {
      const existingTrackIds = new Set(pc.getSenders().map((s) => s.track?.id).filter(Boolean));
      for (const track of media.stream.getTracks()) {
        if (!existingTrackIds.has(track.id)) {
          pc.addTrack(track, media.stream);
        }
      }
    }
    phaseRef.current = 'connecting';
    closeSystemCallNotification(info.callId).catch(() => {});
    setLocalStream(media.stream);
    setAudioMuted(false);
    setVideoEnabled(media.gotVideo);
    setScreenSharing(false);
    setFacingMode('user');
    setPhase('connecting');
    setCallStatusText('Waiting for caller...');

    const acceptTargets = info.callerId ? [info.callerId] : info.targetUserIds;
    emitSignal(
      'call:accept',
      {
        callId: info.callId,
        userName: me.name,
        userAvatarUrl: me.avatarUrl || '',
      },
      acceptTargets.length > 0 ? { targetUserIds: acceptTargets } : undefined
    );
  }, [acquireLocalMedia, emitSignal, resetToIdle, stopRingTone]);

  const declineCall = useCallback(() => {
    const me = currentUserRef.current;
    const info = callInfoRef.current;
    if (!me || !info) return;
    closeSystemCallNotification(info.callId).catch(() => {});
    emitSignal('call:reject', {
      callId: info.callId,
      userName: me.name,
      reason: 'declined',
    });
    resetToIdle(null);
  }, [emitSignal, resetToIdle]);

  const acceptCallRef = useRef<(() => Promise<void>) | null>(null);
  const declineCallRef = useRef<(() => void) | null>(null);
  acceptCallRef.current = acceptCall;
  declineCallRef.current = declineCall;

  const handleExternalCallAction = useCallback(
    (action: 'answer' | 'decline' | 'open', callId?: string) => {
      if (action === 'open') {
        setMinimized(false);
        return;
      }
      if (phaseRef.current === 'incoming' && callInfoRef.current) {
        if (!callId || callInfoRef.current.callId === callId) {
          if (action === 'answer') {
            acceptCall().catch(() => {});
          } else {
            declineCall();
          }
          return;
        }
      }
      if (callId) {
        pendingCallActionRef.current = { callId, action };
      }
    },
    [acceptCall, declineCall]
  );

  const endCall = useCallback(() => {
    const info = callInfoRef.current;
    const curPhase = phaseRef.current;
    if (!info) {
      resetToIdle(null);
      return;
    }
    const reason: CallLogStatus = curPhase === 'outgoing' ? 'canceled' : 'completed';
    const serverReason = curPhase === 'outgoing' ? 'canceled' : 'ended';
    const durationSeconds = info.connectedAt
      ? Math.max(0, Math.round((Date.now() - info.connectedAt) / 1000))
      : 0;
    emitSignal('call:hangup', {
      callId: info.callId,
      reason: serverReason,
    });
    resetToIdle(info, reason, durationSeconds);
  }, [emitSignal, resetToIdle]);

  const toggleMute = useCallback(() => {
    const stream = localStreamRef.current;
    const info = callInfoRef.current;
    if (!stream) return;
    const nextMuted = !audioMutedRef.current;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    setAudioMuted(nextMuted);
    if (info) {
      broadcastMediaState(info.callId, nextMuted, videoEnabledRef.current, screenSharingRef.current);
    }
  }, [broadcastMediaState]);

  const toggleCamera = useCallback(async () => {
    const stream = localStreamRef.current;
    const info = callInfoRef.current;
    if (!stream || !info) return;

    const currentVideoTracks = stream.getVideoTracks();
    if (currentVideoTracks.length === 0) {
      try {
        const camStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode, width: { ideal: 1280 }, height: { ideal: 720 } },
        });
        const newTrack = camStream.getVideoTracks()[0];
        if (!newTrack) return;
        cameraTrackRef.current = newTrack;
        stream.addTrack(newTrack);
        setLocalStream(new MediaStream(stream.getTracks()));
        setVideoEnabled(true);
        setCallInfo((prev) => (prev ? { ...prev, callType: 'video' } : prev));
        for (const [peerId, pc] of pcsRef.current.entries()) {
          pc.addTrack(newTrack, stream);
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          emitSignal(
            'call:offer',
            {
              callId: info.callId,
              toUserId: peerId,
              sdp: pc.localDescription || offer,
            },
            { toUserId: peerId }
          );
        }
        broadcastMediaState(info.callId, audioMutedRef.current, true, screenSharingRef.current);
      } catch {
        onNotifyRef.current('Could not start camera.');
      }
      return;
    }

    const nextEnabled = !videoEnabledRef.current;
    if (cameraTrackRef.current) {
      cameraTrackRef.current.enabled = nextEnabled;
    } else {
      currentVideoTracks.forEach((t) => {
        t.enabled = nextEnabled;
      });
    }
    setVideoEnabled(nextEnabled);
    broadcastMediaState(info.callId, audioMutedRef.current, nextEnabled, screenSharingRef.current);
  }, [broadcastMediaState, facingMode]);

  const flipCamera = useCallback(async () => {
    const stream = localStreamRef.current;
    if (!stream || screenSharingRef.current) return;
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    try {
      const nextCam = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: nextFacing }, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      const newTrack = nextCam.getVideoTracks()[0];
      if (!newTrack) return;
      const oldTrack = cameraTrackRef.current;
      if (oldTrack) {
        stream.removeTrack(oldTrack);
        oldTrack.stop();
      }
      cameraTrackRef.current = newTrack;
      newTrack.enabled = videoEnabledRef.current;
      stream.addTrack(newTrack);
      for (const pc of pcsRef.current.values()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) await sender.replaceTrack(newTrack);
      }
      setLocalStream(new MediaStream(stream.getTracks()));
      setFacingMode(nextFacing);
    } catch {
      onNotifyRef.current('Could not switch camera.');
    }
  }, [facingMode]);

  const stopScreenShare = useCallback(async () => {
    const info = callInfoRef.current;
    const stream = localStreamRef.current;
    const screenStream = screenStreamRef.current;
    if (!screenStream) return;
    screenStream.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    setScreenSharing(false);

    const camTrack = cameraTrackRef.current;
    for (const pc of pcsRef.current.values()) {
      const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) {
        await sender.replaceTrack(camTrack || null).catch(() => {});
      }
    }
    if (stream) {
      stream.getVideoTracks().forEach((t) => {
        if (t !== camTrack) stream.removeTrack(t);
      });
      if (camTrack && !stream.getVideoTracks().includes(camTrack)) {
        stream.addTrack(camTrack);
      }
      setLocalStream(new MediaStream(stream.getTracks()));
    }
    if (info) {
      broadcastMediaState(info.callId, audioMutedRef.current, Boolean(camTrack && videoEnabledRef.current), false);
    }
  }, [broadcastMediaState]);

  const toggleScreenShare = useCallback(async () => {
    const info = callInfoRef.current;
    const stream = localStreamRef.current;
    if (!info || !stream) return;

    if (screenSharingRef.current) {
      await stopScreenShare();
      return;
    }

    if (!navigator.mediaDevices?.getDisplayMedia) {
      onNotifyRef.current('Screen sharing is not supported on this device.');
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack) return;
      screenStreamRef.current = displayStream;
      setScreenSharing(true);

      let hadVideoSender = false;
      for (const pc of pcsRef.current.values()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) {
          hadVideoSender = true;
          await sender.replaceTrack(screenTrack);
        } else {
          pc.addTrack(screenTrack, stream);
        }
      }

      if (!hadVideoSender) {
        for (const [peerId, pc] of pcsRef.current.entries()) {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          emitSignal(
            'call:offer',
            {
              callId: info.callId,
              toUserId: peerId,
              sdp: pc.localDescription || offer,
            },
            { toUserId: peerId }
          );
        }
      }

      screenTrack.onended = () => {
        stopScreenShare().catch(() => {});
      };

      const previewTracks = [...stream.getAudioTracks(), screenTrack];
      setLocalStream(new MediaStream(previewTracks));
      broadcastMediaState(info.callId, audioMutedRef.current, true, true);
    } catch {
      // User canceled screen share picker
    }
  }, [broadcastMediaState, stopScreenShare]);

  // Fetch optional server-side ICE/TURN configuration once on mount
  useEffect(() => {
    let active = true;
    fetch('/api/calls/ice-servers', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { iceServers?: RTCIceServer[] } | null) => {
        if (!active || !data || !Array.isArray(data.iceServers) || data.iceServers.length === 0) return;
        iceServersRef.current = data.iceServers;
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Watchdog while stuck in 'connecting' so dropped offers/answers retry automatically
  useEffect(() => {
    if (phase !== 'connecting' || !callInfo?.callId) return;
    const callId = callInfo.callId;

    const retryHandshake = () => {
      if (phaseRef.current !== 'connecting' || callInfoRef.current?.callId !== callId) return;
      const me = currentUserRef.current;
      const info = callInfoRef.current;
      if (!me || !info) return;

      if (!info.isCaller) {
        const hasRemoteDesc = Array.from(pcsRef.current.values()).some((pc) => Boolean(pc.remoteDescription));
        if (!hasRemoteDesc) {
          const targets = info.callerId ? [info.callerId] : info.targetUserIds;
          emitSignal(
            'call:accept',
            {
              callId,
              userName: me.name,
              userAvatarUrl: me.avatarUrl || '',
            },
            targets.length > 0 ? { targetUserIds: targets } : undefined
          );
        }
      } else {
        for (const peerId of info.targetUserIds) {
          const pc = pcsRef.current.get(peerId);
          if (!pc || !pc.remoteDescription) {
            sendOfferToPeer(callId, peerId, undefined, undefined, { iceRestart: Boolean(pc?.localDescription) }).catch(
              () => {}
            );
          }
        }
      }
    };

    const retryTimer1 = setTimeout(retryHandshake, 3000);
    const retryTimer2 = setTimeout(retryHandshake, 7000);

    const checkNetworkTimer = setTimeout(() => {
      if (phaseRef.current !== 'connecting' || callInfoRef.current?.callId !== callId) return;
      const info = callInfoRef.current;
      if (!info) return;
      let hasRemoteDesc = false;
      for (const [peerId, pc] of pcsRef.current.entries()) {
        if (
          pc.connectionState === 'connected' ||
          pc.iceConnectionState === 'connected' ||
          pc.iceConnectionState === 'completed'
        ) {
          markPeerConnected(peerId);
          return;
        }
        if (pc.remoteDescription) hasRemoteDesc = true;
      }
      if (!hasRemoteDesc) {
        setCallStatusText(
          info.isCaller
            ? 'Waiting for response from other device...'
            : 'Waiting for caller to finish connecting...'
        );
      } else {
        setCallStatusText('Network is slow or blocking direct call...');
      }
      const targets = info.isCaller
        ? info.targetUserIds
        : info.callerId
          ? [info.callerId]
          : info.targetUserIds;
      for (const peerId of targets) {
        attemptIceRestart(callId, peerId).catch(() => {});
      }
    }, 11_000);

    const slowTimer = setTimeout(() => {
      if (phaseRef.current !== 'connecting' || callInfoRef.current?.callId !== callId) return;
      const hasRemoteDesc = Array.from(pcsRef.current.values()).some((pc) => Boolean(pc.remoteDescription));
      setCallStatusText(
        hasRemoteDesc
          ? 'Direct connection blocked — try Wi-Fi or turn on TURN.'
          : 'No response from the other device — try calling again.'
      );
    }, 22_000);

    return () => {
      clearTimeout(retryTimer1);
      clearTimeout(retryTimer2);
      clearTimeout(checkNetworkTimer);
      clearTimeout(slowTimer);
    };
  }, [phase, callInfo?.callId, attemptIceRestart, emitSignal, markPeerConnected, sendOfferToPeer]);

  useEffect(() => {
    return () => {
      cleanupMediaAndPeers();
    };
  }, [cleanupMediaAndPeers]);

  return {
    phase,
    callInfo,
    localStream,
    remotePeers,
    audioMuted,
    videoEnabled,
    screenSharing,
    facingMode,
    minimized,
    elapsedSeconds,
    callStatusText,
    setMinimized,
    startCall,
    acceptCall,
    declineCall,
    endCall,
    toggleMute,
    toggleCamera,
    flipCamera,
    toggleScreenShare,
    handleExternalCallAction,
    handleRelaySignal,
  };
}
