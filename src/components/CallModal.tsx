import { useEffect, useRef } from 'react';
import {
  BellRing,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  MonitorUp,
  Phone,
  PhoneOff,
  SwitchCamera,
  Video,
  VideoOff,
  WifiOff,
} from 'lucide-react';
import type { ActiveCallInfo, RemotePeerState } from '../hooks/useWebRTCCall';
import type { CallPhase, ChatUser } from '../types/chat';
import { Avatar } from './Avatar';

interface CallModalProps {
  phase: CallPhase;
  callInfo: ActiveCallInfo | null;
  currentUser: ChatUser | null;
  localStream: MediaStream | null;
  remotePeers: RemotePeerState[];
  audioMuted: boolean;
  videoEnabled: boolean;
  screenSharing: boolean;
  facingMode: 'user' | 'environment';
  minimized: boolean;
  elapsedSeconds: number;
  callStatusText: string;
  onSetMinimized: (value: boolean) => void;
  onAccept: () => void;
  onDecline: () => void;
  onEnd: () => void;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onFlipCamera: () => void;
  onToggleScreenShare: () => void;
}

function formatCallTimer(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function RemoteAudioPlayer({ peer }: { peer: RemotePeerState }) {
  const audioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    if (peer.stream) {
      if (el.srcObject !== peer.stream) {
        el.srcObject = peer.stream;
      }
      el.play().catch(() => {});
    } else {
      el.srcObject = null;
    }
  }, [peer.stream]);

  return <audio ref={audioRef} autoPlay playsInline className="hidden" />;
}

function RemoteVideoTile({
  peer,
  isSingle,
}: {
  peer: RemotePeerState;
  isSingle: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hasLiveVideo =
    Boolean(peer.stream) &&
    peer.videoEnabled &&
    peer.stream!.getVideoTracks().some((t) => t.readyState === 'live');

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (peer.stream && hasLiveVideo) {
      if (el.srcObject !== peer.stream) {
        el.srcObject = peer.stream;
      }
      el.play().catch(() => {});
    } else {
      el.srcObject = null;
    }
  }, [peer.stream, hasLiveVideo]);

  return (
    <div
      className={`relative overflow-hidden bg-[#14171c] flex items-center justify-center ${
        isSingle ? 'h-full w-full' : 'rounded-2xl border border-white/10 min-h-[200px]'
      }`}
    >
      {hasLiveVideo ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`h-full w-full ${peer.screenSharing ? 'object-contain bg-black' : 'object-cover'}`}
        />
      ) : (
        <div className="flex flex-col items-center justify-center gap-3 p-6">
          <div className="relative">
            <div className="absolute -inset-2 rounded-full bg-[var(--accent-primary)]/15 animate-pulse" />
            <Avatar
              name={peer.name}
              seed={peer.userId}
              src={peer.avatarUrl}
              size="xl"
            />
          </div>
          <div className="text-center">
            <p className="font-display text-base font-semibold text-white">{peer.name}</p>
            <p className="text-xs text-white/60 mt-0.5">
              {peer.connectionState === 'connected'
                ? peer.audioMuted
                  ? 'Muted'
                  : 'Camera off'
                : 'Connecting...'}
            </p>
          </div>
        </div>
      )}

      <div className="absolute bottom-3 left-3 flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/55 backdrop-blur-md text-white text-xs font-medium border border-white/10">
        <span className="truncate max-w-[140px]">{peer.name}</span>
        {peer.audioMuted && <MicOff className="h-3.5 w-3.5 text-rose-400 shrink-0" />}
        {peer.screenSharing && (
          <span className="text-[10px] font-semibold uppercase tracking-wide text-emerald-300 ml-0.5">
            Screen
          </span>
        )}
      </div>
    </div>
  );
}

function LocalVideoPreview({
  stream,
  user,
  videoEnabled,
  screenSharing,
  facingMode,
}: {
  stream: MediaStream | null;
  user: ChatUser | null;
  videoEnabled: boolean;
  screenSharing: boolean;
  facingMode: 'user' | 'environment';
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const showVideo =
    Boolean(stream) &&
    (videoEnabled || screenSharing) &&
    stream!.getVideoTracks().some((t) => t.readyState === 'live');

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (stream && showVideo) {
      if (el.srcObject !== stream) {
        el.srcObject = stream;
      }
      el.play().catch(() => {});
    } else {
      el.srcObject = null;
    }
  }, [stream, showVideo]);

  return (
    <div className="absolute bottom-24 right-4 sm:bottom-28 sm:right-6 z-20 w-28 h-40 sm:w-36 sm:h-52 rounded-2xl overflow-hidden bg-[#1a1d24] border border-white/20 shadow-[0_12px_32px_rgba(0,0,0,0.5)] flex items-center justify-center">
      {showVideo ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`h-full w-full ${
            screenSharing ? 'object-contain bg-black' : 'object-cover'
          } ${!screenSharing && facingMode === 'user' ? 'scale-x-[-1]' : ''}`}
        />
      ) : (
        <div className="flex flex-col items-center gap-1.5">
          <Avatar
            name={user?.name || 'You'}
            seed={user?.id || 'me'}
            src={user?.avatarUrl}
            size="md"
          />
          <span className="text-[10px] font-medium text-white/70">You</span>
        </div>
      )}
    </div>
  );
}

export function CallModal({
  phase,
  callInfo,
  currentUser,
  localStream,
  remotePeers,
  audioMuted,
  videoEnabled,
  screenSharing,
  facingMode,
  minimized,
  elapsedSeconds,
  callStatusText,
  onSetMinimized,
  onAccept,
  onDecline,
  onEnd,
  onToggleMute,
  onToggleCamera,
  onFlipCamera,
  onToggleScreenShare,
}: CallModalProps) {
  if (phase === 'idle' || !callInfo) return null;

  const isVideoMode =
    callInfo.callType === 'video' ||
    videoEnabled ||
    screenSharing ||
    remotePeers.some((p) => p.videoEnabled || p.screenSharing);

  const connectedPeers = remotePeers.filter((p) => p.connectionState === 'connected');
  const displayPeers = connectedPeers.length > 0 ? connectedPeers : remotePeers;
  const canScreenShare = typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getDisplayMedia);

  const audioPlayers = (
    <div aria-hidden="true" className="hidden">
      {remotePeers.map((peer) => (
        <RemoteAudioPlayer key={peer.userId} peer={peer} />
      ))}
    </div>
  );

  if (minimized && phase !== 'incoming') {
    return (
      <>
        {audioPlayers}
        <div className="fixed top-4 right-4 z-[70] flex items-center gap-3 pl-2.5 pr-2 py-2 rounded-2xl bg-[#111418]/95 backdrop-blur-xl text-white border border-white/15 shadow-[0_14px_40px_rgba(0,0,0,0.45)] max-w-[calc(100vw-2rem)]">
          <button
            type="button"
            onClick={() => onSetMinimized(false)}
            className="flex items-center gap-2.5 min-w-0 text-left hover:opacity-90 transition-opacity"
            title="Return to call"
          >
            <div className="relative shrink-0">
              <Avatar
                name={callInfo.remoteLabel}
                seed={callInfo.conversationId}
                src={callInfo.remoteAvatarUrl}
                size="sm"
              />
              <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 border-2 border-[#111418]" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold truncate max-w-[130px] leading-tight">
                {callInfo.remoteLabel}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-emerald-400 leading-tight mt-0.5">
                {phase === 'active' ? formatCallTimer(elapsedSeconds) : callStatusText || 'Calling...'}
              </div>
            </div>
          </button>

          <div className="flex items-center gap-1 shrink-0 pl-1 border-l border-white/10">
            <button
              type="button"
              onClick={onToggleMute}
              className={`h-8 w-8 rounded-xl flex items-center justify-center transition-colors ${
                audioMuted ? 'bg-rose-500/25 text-rose-300' : 'bg-white/10 hover:bg-white/20 text-white'
              }`}
              title={audioMuted ? 'Unmute microphone' : 'Mute microphone'}
              aria-label={audioMuted ? 'Unmute microphone' : 'Mute microphone'}
            >
              {audioMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => onSetMinimized(false)}
              className="h-8 w-8 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
              title="Expand call"
              aria-label="Expand call"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onEnd}
              className="h-8 w-8 rounded-xl bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center transition-colors"
              title="End call"
              aria-label="End call"
            >
              <PhoneOff className="h-4 w-4" />
            </button>
          </div>
        </div>
      </>
    );
  }

  if (phase === 'incoming') {
    return (
      <>
        {audioPlayers}
        <div
          role="dialog"
          aria-modal="true"
          aria-label={callInfo.callType === 'video' ? 'Incoming video call' : 'Incoming voice call'}
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 backdrop-blur-md p-4"
        >
          <div className="w-full max-w-sm rounded-3xl bg-[#14171c] border border-white/12 shadow-[0_24px_64px_rgba(0,0,0,0.65)] p-7 flex flex-col items-center text-center text-white">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 text-xs font-medium text-white/85 mb-6">
              {callInfo.callType === 'video' ? (
                <Video className="h-3.5 w-3.5 text-[#3ea6ff]" />
              ) : (
                <Phone className="h-3.5 w-3.5 text-emerald-400" />
              )}
              <span>
                {callInfo.callType === 'video' ? 'Incoming video call' : 'Incoming voice call'}
              </span>
            </div>

            <div className="relative mb-5">
              <div className="absolute -inset-4 rounded-full border border-emerald-400/30 animate-ping" />
              <div className="absolute -inset-2 rounded-full bg-emerald-500/15" />
              <Avatar
                name={callInfo.remoteLabel}
                seed={callInfo.conversationId}
                src={callInfo.remoteAvatarUrl}
                size="xl"
              />
            </div>

            <h2 className="font-display text-xl font-semibold tracking-tight text-white">
              {callInfo.remoteLabel}
            </h2>
            {callInfo.isGroup && (
              <p className="text-xs text-white/60 mt-1">Group call</p>
            )}

            <div className="mt-8 flex items-center justify-center gap-8">
              <div className="flex flex-col items-center gap-2">
                <button
                  type="button"
                  onClick={onDecline}
                  className="h-14 w-14 rounded-full bg-rose-600 hover:bg-rose-500 active:scale-95 text-white flex items-center justify-center shadow-lg transition-all"
                  aria-label="Decline call"
                >
                  <PhoneOff className="h-6 w-6" />
                </button>
                <span className="text-xs text-white/70">Decline</span>
              </div>

              <div className="flex flex-col items-center gap-2">
                <button
                  type="button"
                  onClick={onAccept}
                  className="h-14 w-14 rounded-full bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white flex items-center justify-center shadow-lg transition-all"
                  aria-label="Accept call"
                >
                  {callInfo.callType === 'video' ? (
                    <Video className="h-6 w-6" />
                  ) : (
                    <Phone className="h-6 w-6" />
                  )}
                </button>
                <span className="text-xs text-white/70">Accept</span>
              </div>
            </div>
          </div>
        </div>
      </>
    );
  }

  const gridColsClass =
    displayPeers.length <= 1
      ? 'grid-cols-1'
      : displayPeers.length === 2
      ? 'grid-cols-1 sm:grid-cols-2 gap-3 p-3 pt-16 pb-28'
      : 'grid-cols-2 gap-3 p-3 pt-16 pb-28';

  return (
    <>
      {audioPlayers}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={callInfo.callType === 'video' ? 'Video call' : 'Voice call'}
        className="fixed inset-0 z-[80] bg-[#0b0d10] text-white flex flex-col overflow-hidden"
      >
        <div className="absolute top-0 inset-x-0 z-20 flex items-center justify-between px-4 sm:px-6 py-4 bg-gradient-to-b from-black/70 via-black/35 to-transparent">
          <div className="min-w-0">
            <h2 className="font-display text-sm sm:text-base font-semibold truncate text-white">
              {callInfo.remoteLabel}
            </h2>
            <div className="flex items-center gap-2 text-xs text-white/75 mt-0.5">
              <span
                className={`h-2 w-2 rounded-full ${
                  phase === 'active'
                    ? 'bg-emerald-400'
                    : 'bg-amber-400 animate-pulse'
                }`}
              />
              <span className="font-mono tabular-nums">
                {phase === 'active'
                  ? formatCallTimer(elapsedSeconds)
                  : callStatusText || (phase === 'outgoing' ? 'Calling...' : 'Connecting...')}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onSetMinimized(true)}
            className="h-9 w-9 rounded-xl bg-white/12 hover:bg-white/20 backdrop-blur-md text-white flex items-center justify-center transition-colors"
            title="Minimize call"
            aria-label="Minimize call"
          >
            <Minimize2 className="h-4 w-4" />
          </button>
        </div>

        {phase === 'active' && isVideoMode ? (
          <div className={`flex-1 grid ${gridColsClass} h-full w-full relative`}>
            {displayPeers.map((peer) => (
              <RemoteVideoTile
                key={peer.userId}
                peer={peer}
                isSingle={displayPeers.length <= 1}
              />
            ))}
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center px-6 text-center relative">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(62,166,255,0.12),transparent_60%)] pointer-events-none" />
            {phase === 'active' && displayPeers.length > 1 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-6 max-w-2xl relative z-10">
                {displayPeers.map((peer) => (
                  <div key={peer.userId} className="flex flex-col items-center gap-2.5">
                    <div className="relative">
                      <Avatar
                        name={peer.name}
                        seed={peer.userId}
                        src={peer.avatarUrl}
                        size="xl"
                      />
                      {peer.audioMuted && (
                        <span className="absolute -bottom-1 -right-1 h-7 w-7 rounded-full bg-rose-600 text-white flex items-center justify-center border-2 border-[#0b0d10]">
                          <MicOff className="h-3.5 w-3.5" />
                        </span>
                      )}
                    </div>
                    <span className="text-sm font-medium text-white truncate max-w-[140px]">
                      {peer.name}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="relative z-10 flex flex-col items-center">
                <div className="relative mb-6">
                  {phase !== 'active' && (
                    <div className="absolute -inset-5 rounded-full border border-white/15 animate-ping" />
                  )}
                  <div className="absolute -inset-2.5 rounded-full bg-white/8" />
                  <Avatar
                    name={callInfo.remoteLabel}
                    seed={callInfo.conversationId}
                    src={callInfo.remoteAvatarUrl}
                    size="xl"
                  />
                </div>
                <h3 className="font-display text-2xl font-semibold tracking-tight text-white">
                  {callInfo.remoteLabel}
                </h3>
                <p className="text-sm text-white/65 mt-1.5 font-mono tabular-nums">
                  {phase === 'active'
                    ? formatCallTimer(elapsedSeconds)
                    : callStatusText || (phase === 'outgoing' ? 'Calling...' : 'Connecting...')}
                </p>
                {phase === 'outgoing' &&
                  ((callInfo.ringingTargets?.length || 0) > 0 ||
                    typeof callInfo.pushSentCount === 'number') && (
                    <div
                      className={`mt-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border ${
                        (callInfo.ringingTargets?.length || 0) > 0 ||
                        (callInfo.pushSentCount || 0) > 0
                          ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-300'
                          : (callInfo.onlineTargets?.length || 0) === 0
                            ? 'bg-amber-500/15 border-amber-400/30 text-amber-200'
                            : 'bg-white/10 border-white/15 text-white/75'
                      }`}
                    >
                      {(callInfo.ringingTargets?.length || 0) > 0 ? (
                        <>
                          <BellRing className="h-3.5 w-3.5" />
                          <span>Ringing on recipient's device</span>
                        </>
                      ) : (callInfo.pushSentCount || 0) > 0 ? (
                        <>
                          <BellRing className="h-3.5 w-3.5" />
                          <span>Device alert sent</span>
                        </>
                      ) : (callInfo.onlineTargets?.length || 0) === 0 ? (
                        <>
                          <WifiOff className="h-3.5 w-3.5" />
                          <span>Waiting for recipient to come online</span>
                        </>
                      ) : (
                        <>
                          <BellRing className="h-3.5 w-3.5" />
                          <span>Ringing live in app</span>
                        </>
                      )}
                    </div>
                  )}
                {phase === 'active' && displayPeers[0]?.audioMuted && (
                  <div className="mt-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/20 text-rose-300 text-xs font-medium">
                    <MicOff className="h-3.5 w-3.5" />
                    <span>Muted</span>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {isVideoMode && (
          <LocalVideoPreview
            stream={localStream}
            user={currentUser}
            videoEnabled={videoEnabled}
            screenSharing={screenSharing}
            facingMode={facingMode}
          />
        )}

        <div className="absolute bottom-0 inset-x-0 z-20 flex items-center justify-center px-4 pb-6 pt-8 bg-gradient-to-t from-black/80 via-black/40 to-transparent">
          <div className="flex items-center gap-2.5 sm:gap-3.5 px-4 py-3 rounded-2xl bg-[#181c22]/90 backdrop-blur-xl border border-white/12 shadow-[0_12px_36px_rgba(0,0,0,0.5)]">
            <button
              type="button"
              onClick={onToggleMute}
              className={`h-12 w-12 rounded-full flex items-center justify-center transition-all active:scale-95 ${
                audioMuted
                  ? 'bg-white text-[#0b0d10]'
                  : 'bg-white/14 hover:bg-white/22 text-white'
              }`}
              title={audioMuted ? 'Unmute microphone' : 'Mute microphone'}
              aria-label={audioMuted ? 'Unmute microphone' : 'Mute microphone'}
            >
              {audioMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
            </button>

            <button
              type="button"
              onClick={onToggleCamera}
              className={`h-12 w-12 rounded-full flex items-center justify-center transition-all active:scale-95 ${
                videoEnabled
                  ? 'bg-white/14 hover:bg-white/22 text-white'
                  : 'bg-white text-[#0b0d10]'
              }`}
              title={videoEnabled ? 'Turn off camera' : 'Turn on camera'}
              aria-label={videoEnabled ? 'Turn off camera' : 'Turn on camera'}
            >
              {videoEnabled ? <Video className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}
            </button>

            {videoEnabled && !screenSharing && (
              <button
                type="button"
                onClick={onFlipCamera}
                className="h-12 w-12 rounded-full bg-white/14 hover:bg-white/22 text-white flex items-center justify-center transition-all active:scale-95"
                title="Switch camera"
                aria-label="Switch camera"
              >
                <SwitchCamera className="h-5 w-5" />
              </button>
            )}

            {canScreenShare && (
              <button
                type="button"
                onClick={onToggleScreenShare}
                className={`hidden sm:flex h-12 w-12 rounded-full items-center justify-center transition-all active:scale-95 ${
                  screenSharing
                    ? 'bg-emerald-500 text-white'
                    : 'bg-white/14 hover:bg-white/22 text-white'
                }`}
                title={screenSharing ? 'Stop sharing screen' : 'Share screen'}
                aria-label={screenSharing ? 'Stop sharing screen' : 'Share screen'}
              >
                <MonitorUp className="h-5 w-5" />
              </button>
            )}

            <button
              type="button"
              onClick={onEnd}
              className="h-12 w-14 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center transition-all active:scale-95 ml-1"
              title="End call"
              aria-label="End call"
            >
              <PhoneOff className="h-5 w-5" />
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
