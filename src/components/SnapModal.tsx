import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Camera,
  Check,
  Flame,
  ImagePlus,
  Loader2,
  RotateCcw,
  Send,
  SwitchCamera,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { formatSidebarTimestamp } from '../lib/appwriteConfig';
import type { ChatMessage, ChatUser } from '../types/chat';
import { Avatar } from './Avatar';

const PHOTO_SNAP_DURATION_MS = 10000;
const MAX_SNAP_BYTES = 10 * 1024 * 1024;

export interface SnapRecipientOption {
  id: string;
  title: string;
  subtitle?: string;
  peer?: ChatUser;
  isGroup?: boolean;
}

export interface SnapModalProps {
  open: boolean;
  mode: 'view' | 'send';
  conversationTitle: string;
  peerUser?: ChatUser;
  currentUserId: string;
  snapMessage?: ChatMessage | null;
  isReplayView?: boolean;
  autoStartCamera?: boolean;
  recipientOptions?: SnapRecipientOption[];
  initialSelectedConvIds?: string[];
  onClose: () => void;
  onSendSnap: (
    file: File,
    mediaKind: 'image' | 'video',
    caption: string,
    targetConvIds?: string[]
  ) => Promise<void>;
  onRecordView: (messageId: string, action: 'view' | 'replay') => Promise<ChatMessage | null>;
  onSwitchToSend: () => void;
  onSwitchToReplay: (message: ChatMessage) => void;
}

export function SnapModal({
  open,
  mode,
  conversationTitle,
  peerUser,
  currentUserId,
  snapMessage,
  isReplayView = false,
  autoStartCamera = false,
  recipientOptions,
  initialSelectedConvIds,
  onClose,
  onSendSnap,
  onRecordView,
  onSwitchToSend,
  onSwitchToReplay,
}: SnapModalProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [mediaKind, setMediaKind] = useState<'image' | 'video'>('image');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [muted, setMuted] = useState(false);
  const [progress, setProgress] = useState(0);
  const [viewedDone, setViewedDone] = useState(false);
  const [viewRecordedFor, setViewRecordedFor] = useState<string | null>(null);
  const [latestSnapMsg, setLatestSnapMsg] = useState<ChatMessage | null>(snapMessage || null);
  const [selectedRecipientIds, setSelectedRecipientIds] = useState<string[]>([]);
  const showRecipientPicker = Boolean(recipientOptions && recipientOptions.length > 0);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoPreviewRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    setLatestSnapMsg(snapMessage || null);
  }, [snapMessage]);

  useEffect(() => {
    if (!open) {
      stopCamera();
      setSelectedFile(null);
      setCaption('');
      setError(null);
      setProgress(0);
      setViewedDone(false);
      setViewRecordedFor(null);
      setSelectedRecipientIds([]);
      if (timerRef.current) clearInterval(timerRef.current);
      return;
    }
    if (mode === 'send') {
      if (initialSelectedConvIds && initialSelectedConvIds.length > 0) {
        setSelectedRecipientIds(initialSelectedConvIds);
      } else if (recipientOptions && recipientOptions.length === 1) {
        setSelectedRecipientIds([recipientOptions[0].id]);
      } else {
        setSelectedRecipientIds([]);
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, mode, onClose]);

  useEffect(() => {
    if (!open || mode !== 'send' || !autoStartCamera || selectedFile) return;
    startCamera(facingMode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode, autoStartCamera]);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  // Reset progress when entering view mode or changing snap/replay state
  useEffect(() => {
    if (!open || mode !== 'view' || !snapMessage) return;
    stopCamera();
    setProgress(0);
    setViewedDone(false);

    const recordKey = `${snapMessage.id}:${isReplayView ? 'replay' : 'view'}`;
    if (viewRecordedFor !== recordKey && snapMessage.senderId !== currentUserId) {
      setViewRecordedFor(recordKey);
      onRecordView(snapMessage.id, isReplayView ? 'replay' : 'view')
        .then((updated) => {
          if (updated) setLatestSnapMsg(updated);
        })
        .catch(() => {});
    }

    const isPhoto = snapMessage.attachment?.snap?.mediaKind !== 'video';
    if (isPhoto) {
      const start = Date.now();
      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = setInterval(() => {
        const pct = Math.min(100, ((Date.now() - start) / PHOTO_SNAP_DURATION_MS) * 100);
        setProgress(pct);
        if (pct >= 100) {
          if (timerRef.current) clearInterval(timerRef.current);
          setViewedDone(true);
        }
      }, 60);
      return () => {
        if (timerRef.current) clearInterval(timerRef.current);
      };
    }
  }, [open, mode, snapMessage?.id, isReplayView]);

  // Clean up camera on unmount
  useEffect(() => {
    return () => {
      stopCamera();
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  if (!open) return null;

  const startCamera = async (facing: 'user' | 'environment' = facingMode) => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Camera not available in this browser — pick a photo or video below.');
      return;
    }
    try {
      stopCamera();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: facing },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoPreviewRef.current) {
          videoPreviewRef.current.srcObject = stream;
          videoPreviewRef.current.play().catch(() => {});
        }
      });
    } catch {
      setError('Camera permission denied — choose a photo or video file instead.');
    }
  };

  const capturePhoto = () => {
    const video = videoPreviewRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `snap-${Date.now()}.jpg`, { type: 'image/jpeg' });
        setMediaKind('image');
        setSelectedFile(file);
        stopCamera();
      },
      'image/jpeg',
      0.9
    );
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) {
      setError('Choose a photo or video file.');
      return;
    }
    if (file.size > MAX_SNAP_BYTES) {
      setError('Snaps must be 10 MB or smaller.');
      return;
    }
    setError(null);
    stopCamera();
    setMediaKind(file.type.startsWith('video/') ? 'video' : 'image');
    setSelectedFile(file);
  };

  const toggleRecipient = (convId: string) => {
    setSelectedRecipientIds((prev) =>
      prev.includes(convId) ? prev.filter((id) => id !== convId) : [...prev, convId]
    );
    setError(null);
  };

  const handleSend = async () => {
    if (!selectedFile) {
      setError('Capture or choose a photo or video first.');
      return;
    }
    if (showRecipientPicker && selectedRecipientIds.length === 0) {
      setError('Pick at least one chat or friend to send this Snap to.');
      return;
    }
    setSending(true);
    setError(null);
    try {
      await onSendSnap(
        selectedFile,
        mediaKind,
        caption.trim(),
        showRecipientPicker ? selectedRecipientIds : undefined
      );
      setSelectedFile(null);
      setCaption('');
      setSelectedRecipientIds([]);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send Snap.');
    } finally {
      setSending(false);
    }
  };

  // --- VIEW MODE (disappearing photo/video snap) ---
  if (mode === 'view' && snapMessage) {
    const activeUrl = snapMessage.attachment?.url || latestSnapMsg?.attachment?.url || '';
    const isVideo = snapMessage.attachment?.snap?.mediaKind === 'video';
    const replayedBy = latestSnapMsg?.attachment?.snap?.replayedBy || snapMessage.attachment?.snap?.replayedBy || [];
    const viewsCount =
      latestSnapMsg?.attachment?.snap?.views[currentUserId] ??
      snapMessage.attachment?.snap?.views[currentUserId] ??
      0;
    const isSender = snapMessage.senderId === currentUserId;
    const canReplay = !isSender && !replayedBy.includes(currentUserId) && viewsCount < 2 && Boolean(activeUrl);

    return (
      <div
        className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center p-2 sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-label="Snap viewer"
        onClick={onClose}
      >
        <div
          className="relative w-full max-w-[430px] h-[88dvh] max-h-[780px] rounded-3xl overflow-hidden bg-[#0E1318] border border-white/10 shadow-2xl flex flex-col"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Progress Bar */}
          <div className="absolute top-3 left-3 right-3 z-20 h-1 rounded-full bg-white/25 overflow-hidden">
            <div
              className="h-full bg-white transition-all duration-75"
              style={{ width: `${viewedDone ? 100 : progress}%` }}
            />
          </div>

          {/* Header Overlay */}
          <div className="absolute top-6 left-3 right-3 z-20 flex items-center justify-between gap-2 text-white">
            <div className="flex items-center gap-2.5 min-w-0">
              <Avatar
                name={snapMessage.senderName}
                seed={snapMessage.senderId}
                src={peerUser?.avatarUrl || ''}
                size="sm"
              />
              <div className="min-w-0">
                <div className="text-sm font-semibold truncate drop-shadow">
                  {isSender ? 'Your Snap' : snapMessage.senderName}
                </div>
                <div className="text-[11px] text-white/80 drop-shadow">
                  {isReplayView ? 'Replay · 2 of 2' : isSender ? 'Sent Snap · Preview' : 'View once · 1 of 1'}{' '}
                  · {formatSidebarTimestamp(snapMessage.createdAt)}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {isVideo && !viewedDone && (
                <button
                  type="button"
                  onClick={() => setMuted((m) => !m)}
                  className="h-9 w-9 rounded-full bg-black/45 hover:bg-black/65 text-white flex items-center justify-center transition-colors"
                  aria-label={muted ? 'Unmute' : 'Mute'}
                >
                  {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="h-9 w-9 rounded-full bg-black/45 hover:bg-black/65 text-white flex items-center justify-center transition-colors"
                aria-label="Close snap"
              >
                <X className="h-4.5 w-4.5" />
              </button>
            </div>
          </div>

          {/* Media Stage */}
          <div className="flex-1 relative flex items-center justify-center bg-black overflow-hidden">
            {viewedDone || !activeUrl ? (
              <div className="px-6 text-center space-y-4">
                <div className="mx-auto h-14 w-14 rounded-full bg-white/10 text-white/90 flex items-center justify-center">
                  <Flame className="h-7 w-7" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-display text-lg font-semibold text-white">
                    {isReplayView ? 'Snap disappeared' : 'Snap viewed'}
                  </h3>
                  <p className="text-xs text-white/70 max-w-[260px] mx-auto">
                    {canReplay
                      ? 'You can replay this Snap one more time before it disappears forever.'
                      : 'This Snap has finished playing and will no longer be visible.'}
                  </p>
                </div>
                <div className="flex items-center justify-center gap-2 pt-2">
                  {canReplay && (
                    <button
                      type="button"
                      onClick={() => onSwitchToReplay(snapMessage)}
                      className="h-9 px-4 rounded-full bg-white text-black text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-white/90 transition-colors"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Replay (1 left)</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onSwitchToSend}
                    className="h-9 px-4 rounded-full bg-[#FFFC00] text-black text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 transition-opacity"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    <span>Snap back</span>
                  </button>
                </div>
              </div>
            ) : isVideo ? (
              <video
                src={activeUrl}
                autoPlay
                playsInline
                muted={muted}
                className="w-full h-full object-contain"
                onTimeUpdate={(e) => {
                  const el = e.currentTarget;
                  if (el.duration && Number.isFinite(el.duration)) {
                    setProgress((el.currentTime / el.duration) * 100);
                  }
                }}
                onEnded={() => setViewedDone(true)}
              />
            ) : (
              <img
                src={activeUrl}
                alt={snapMessage.text || 'Snap'}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain select-none"
                draggable={false}
              />
            )}

            {/* Caption strip over media */}
            {!viewedDone && activeUrl && snapMessage.text && (
              <div className="absolute bottom-20 left-0 right-0 px-4 py-2.5 bg-black/55 backdrop-blur-[2px] text-center">
                <p className="text-sm font-medium text-white break-words">{snapMessage.text}</p>
              </div>
            )}
          </div>

          {/* Bottom Action Bar */}
          {!viewedDone && (
            <div className="px-4 py-3.5 bg-black/80 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-white/75">
                <Flame className="h-3.5 w-3.5 text-rose-400" />
                <span>{isReplayView ? 'Final replay' : 'Disappears after viewing'}</span>
              </span>
              <button
                type="button"
                onClick={onSwitchToSend}
                className="h-8 px-3.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <Camera className="h-3.5 w-3.5" />
                <span>{isSender ? 'New Snap' : 'Snap back'}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // --- SEND MODE (Snap Camera / Photo & Video Upload) ---
  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Send Snap"
      onClick={onClose}
    >
      <div
        className="panel-enter relative w-full max-w-[430px] h-[86dvh] max-h-[760px] rounded-3xl overflow-hidden bg-[#0E1318] border border-white/10 shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <div className="px-4 py-3.5 flex items-center justify-between gap-3 bg-gradient-to-b from-black/70 to-transparent z-20 text-white">
          <div className="flex items-center gap-2.5 min-w-0">
            {showRecipientPicker ? (
              <div className="h-8 w-8 rounded-full bg-[#FFFC00] text-black flex items-center justify-center shrink-0">
                <Camera className="h-4 w-4" strokeWidth={2.2} />
              </div>
            ) : (
              <Avatar
                name={conversationTitle}
                seed={peerUser?.id || conversationTitle}
                src={peerUser?.avatarUrl || ''}
                size="sm"
              />
            )}
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate">
                {showRecipientPicker ? 'Snap Camera' : `Snap to ${conversationTitle}`}
              </div>
              <div className="text-[11px] text-white/75 inline-flex items-center gap-1">
                <Flame className="h-3 w-3 text-rose-400" />
                <span>View once · up to 2x with replay</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="h-9 w-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors shrink-0"
            aria-label="Close"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Camera / Preview / Picker Stage */}
        <div className="flex-1 relative flex items-center justify-center bg-black overflow-hidden">
          {previewUrl ? (
            mediaKind === 'video' ? (
              <video
                src={previewUrl}
                controls
                playsInline
                className="w-full h-full object-contain"
              />
            ) : (
              <img
                src={previewUrl}
                alt="Snap preview"
                className="w-full h-full object-contain"
              />
            )
          ) : cameraActive ? (
            <>
              <video
                ref={videoPreviewRef}
                autoPlay
                playsInline
                muted
                className={`w-full h-full object-cover ${facingMode === 'user' ? '-scale-x-100' : ''}`}
              />
              <div className="absolute bottom-5 left-0 right-0 flex items-center justify-center gap-5">
                <button
                  type="button"
                  onClick={() => {
                    const next = facingMode === 'user' ? 'environment' : 'user';
                    setFacingMode(next);
                    startCamera(next);
                  }}
                  className="h-11 w-11 rounded-full bg-black/55 hover:bg-black/75 text-white flex items-center justify-center"
                  aria-label="Switch camera"
                >
                  <SwitchCamera className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={capturePhoto}
                  className="h-16 w-16 rounded-full border-4 border-white bg-white/20 hover:bg-white/35 transition-colors"
                  aria-label="Take snap photo"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="h-11 w-11 rounded-full bg-black/55 hover:bg-black/75 text-white flex items-center justify-center"
                  aria-label="Upload from device"
                >
                  <ImagePlus className="h-5 w-5" />
                </button>
              </div>
            </>
          ) : (
            <div className="px-6 text-center space-y-5">
              <div className="mx-auto h-16 w-16 rounded-2xl bg-[#FFFC00]/15 text-[#FFFC00] flex items-center justify-center">
                <Camera className="h-8 w-8" />
              </div>
              <div className="space-y-1.5">
                <h3 className="font-display text-lg font-semibold text-white">Send a Snap</h3>
                <p className="text-xs text-white/70 max-w-[260px] mx-auto leading-relaxed">
                  Share a photo or video that disappears after being viewed once (or up to two times if replayed).
                </p>
              </div>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => startCamera()}
                  className="w-full sm:w-auto h-10 px-5 rounded-full bg-[#FFFC00] text-black text-xs font-bold inline-flex items-center justify-center gap-2 hover:opacity-90 transition-opacity"
                >
                  <Camera className="h-4 w-4" />
                  <span>Open camera</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full sm:w-auto h-10 px-5 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <Video className="h-4 w-4" />
                  <span>Choose photo/video</span>
                </button>
              </div>
              {error && <p className="text-xs text-rose-400 max-w-[280px] mx-auto">{error}</p>}
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,video/*"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>

        {/* Bottom Caption + Recipient Picker + Send Controls */}
        {previewUrl && (
          <div className="px-4 py-3.5 bg-[#0E1318] border-t border-white/10 space-y-2.5">
            {showRecipientPicker && recipientOptions && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-white/70">
                  <span>Send to</span>
                  {selectedRecipientIds.length > 0 && (
                    <span className="text-[#FFFC00] font-medium">
                      {selectedRecipientIds.length} selected
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {recipientOptions.map((opt) => {
                    const checked = selectedRecipientIds.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => toggleRecipient(opt.id)}
                        className={`shrink-0 inline-flex items-center gap-1.5 pl-1 pr-2.5 py-1 rounded-full border text-xs transition-colors ${
                          checked
                            ? 'bg-[#FFFC00] text-black border-[#FFFC00] font-semibold'
                            : 'bg-white/10 text-white border-white/15 hover:bg-white/15'
                        }`}
                      >
                        <span className="relative">
                          <Avatar
                            name={opt.title}
                            seed={opt.peer?.id || opt.id}
                            src={opt.peer?.avatarUrl || ''}
                            size="xs"
                          />
                          {checked && (
                            <span className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full bg-black text-[#FFFC00] flex items-center justify-center">
                              <Check className="h-2.5 w-2.5" strokeWidth={3} />
                            </span>
                          )}
                        </span>
                        <span className="max-w-[96px] truncate">{opt.title}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            {error && <p className="text-xs text-rose-400">{error}</p>}
            <input
              type="text"
              maxLength={140}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Add a caption..."
              className="w-full px-3.5 py-2 text-sm rounded-full bg-white/10 text-white placeholder:text-white/50 outline-none focus:ring-1 focus:ring-[#FFFC00]"
            />
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setSelectedFile(null);
                  setCaption('');
                  setError(null);
                  if (autoStartCamera) {
                    startCamera(facingMode);
                  }
                }}
                className="h-9 px-3.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-medium transition-colors"
              >
                Retake
              </button>
              <button
                type="button"
                onClick={handleSend}
                disabled={sending || (showRecipientPicker && selectedRecipientIds.length === 0)}
                className="h-9 px-5 rounded-full bg-[#FFFC00] hover:opacity-90 text-black text-xs font-bold inline-flex items-center gap-1.5 transition-opacity disabled:opacity-50"
              >
                {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                <span>
                  {sending
                    ? 'Sending...'
                    : showRecipientPicker
                      ? selectedRecipientIds.length === 0
                        ? 'Select chat'
                        : selectedRecipientIds.length === 1
                          ? 'Send Snap'
                          : `Send (${selectedRecipientIds.length})`
                      : 'Send Snap'}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
