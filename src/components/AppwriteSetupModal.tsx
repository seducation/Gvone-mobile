import { useState, type FormEvent } from 'react';
import { Check, Copy, Database, Download, Loader2, X, AlertCircle, CheckCircle2 } from 'lucide-react';
import {
  buildEnvSnippet,
  clearAppwriteConfig,
  DEFAULT_APPWRITE_CONFIG,
  saveAppwriteConfig,
} from '../lib/appwriteConfig';
import { testAppwriteConnection } from '../lib/appwriteAdapter';
import type { AppwriteConfig, TransportMode } from '../types/chat';

interface AppwriteSetupModalProps {
  open: boolean;
  config: AppwriteConfig;
  activeMode: TransportMode;
  onClose: () => void;
  onApply: (config: AppwriteConfig, switchToAppwrite: boolean) => void;
  onUseLocal: () => void;
}

const SCHEMA_SUMMARY = [
  {
    name: 'profiles',
    attributes: 'userId (str, req), name (str, req), email (str), phone (str), about (str), avatarUrl (str), isOnline (bool), lastSeen (str)',
    indexes: 'idx_userId (unique)',
  },
  {
    name: 'conversations',
    attributes: 'type (str, req), title (str), description (str), avatarUrl (str), participantIds (str[]), directKey (str), createdBy (str, req), lastMessageText (str), lastMessageSenderId (str), lastMessageAt (str), lastMessageStatus (str), pinnedBy (str[]), mutedBy (str[]), archivedBy (str[]), typingJson (str)',
    indexes: 'idx_participants (key)',
  },
  {
    name: 'messages',
    attributes: 'conversationId (str, req), senderId (str, req), senderName (str, req), text (str), type (str), attachmentJson (str), replyToId (str), replyPreview (str), replySenderName (str), reactionsJson (str), readBy (str[]), starredBy (str[]), edited (bool), deleted (bool), createdAt (str, req)',
    indexes: 'idx_conversation (key)',
  },
  {
    name: 'chat_media (Storage Bucket)',
    attributes: 'Max 15 MB · Permissions: users read/create/update/delete',
    indexes: 'Bucket ID matches VITE_APPWRITE_BUCKET_ID',
  },
];

export function AppwriteSetupModal({
  open,
  config,
  activeMode,
  onClose,
  onApply,
  onUseLocal,
}: AppwriteSetupModalProps) {
  const [tab, setTab] = useState<'connect' | 'schema'>('connect');
  const [draft, setDraft] = useState<AppwriteConfig>(config);
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [copiedEnv, setCopiedEnv] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);

  if (!open) return null;

  const update = (key: keyof AppwriteConfig, value: string) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setStatus(null);
  };

  const handleTest = async () => {
    setTesting(true);
    setStatus(null);
    const result = await testAppwriteConnection(draft);
    setStatus(result);
    setTesting(false);
  };

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.endpoint.trim() || !draft.projectId.trim()) {
      setStatus({ ok: false, message: 'Enter both Appwrite Endpoint and Project ID.' });
      return;
    }
    saveAppwriteConfig(draft);
    onApply(draft, true);
    onClose();
  };

  const handleReset = () => {
    clearAppwriteConfig();
    setDraft({ ...DEFAULT_APPWRITE_CONFIG });
    setStatus(null);
    onUseLocal();
    onClose();
  };

  const envSnippet = buildEnvSnippet(draft);
  const cliCommand = `APPWRITE_ENDPOINT="${draft.endpoint}" APPWRITE_PROJECT_ID="${draft.projectId || 'YOUR_PROJECT_ID'}" APPWRITE_API_KEY="YOUR_API_KEY" node scripts/setup-appwrite.mjs`;

  const copyText = async (text: string, which: 'env' | 'cmd') => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'env') {
        setCopiedEnv(true);
        setTimeout(() => setCopiedEnv(false), 1800);
      } else {
        setCopiedCmd(true);
        setTimeout(() => setCopiedCmd(false), 1800);
      }
    } catch {
      // Clipboard unavailable
    }
  };

  const downloadEnv = () => {
    const blob = new Blob([envSnippet + '\n'], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = '.env.local';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Appwrite backend configuration"
      onClick={onClose}
    >
      <div
        className="modal-enter w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] dark:border-white/[0.08] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-subtle)] dark:border-white/[0.08]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-lg bg-[var(--accent-soft)] flex items-center justify-center text-[var(--accent-primary)] dark:text-[var(--accent-primary)] shrink-0">
              <Database className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display font-semibold text-base text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate">
                Appwrite Configuration
              </h2>
              <p className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                Active backend: {activeMode === 'appwrite' ? 'Appwrite' : 'Local WebSocket Server'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-9 w-9 rounded-lg flex items-center justify-center text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] transition-colors"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="px-6 pt-3 border-b border-[var(--border-subtle)] dark:border-white/[0.08] flex items-center gap-6">
          <button
            type="button"
            onClick={() => setTab('connect')}
            className={`pb-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
              tab === 'connect'
                ? 'border-[var(--accent-primary)] dark:border-[var(--accent-primary)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)]'
                : 'border-transparent text-[var(--text-muted)] dark:text-[var(--text-secondary)] hover:text-[var(--text-primary)] dark:hover:text-[var(--text-primary)]'
            }`}
          >
            Connection Settings
          </button>
          <button
            type="button"
            onClick={() => setTab('schema')}
            className={`pb-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
              tab === 'schema'
                ? 'border-[var(--accent-primary)] dark:border-[var(--accent-primary)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)]'
                : 'border-transparent text-[var(--text-muted)] dark:text-[var(--text-secondary)] hover:text-[var(--text-primary)] dark:hover:text-[var(--text-primary)]'
            }`}
          >
            Database Schema & Setup Script
          </button>
        </div>

        {tab === 'connect' ? (
          <form onSubmit={handleSave} className="flex-1 overflow-y-auto relay-scroll p-6 space-y-4">
            <p className="text-sm text-[var(--text-secondary)] dark:text-[var(--text-secondary)] leading-relaxed">
              Connect Gvone directly to your Appwrite Cloud or self-hosted project for authentication, databases, file storage, and real-time subscriptions. In your Appwrite Console under <strong>Overview → Platforms → Add Platform → Web</strong>, register hostname:{' '}
              <span className="font-mono text-xs text-[var(--text-primary)] dark:text-[var(--text-primary)] select-all">
                {typeof window !== 'undefined' ? window.location.hostname : ''}
              </span>
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[var(--text-secondary)] dark:text-[var(--text-secondary)] mb-1.5">
                  Appwrite Endpoint URL
                </label>
                <input
                  type="url"
                  required
                  value={draft.endpoint}
                  onChange={(e) => update('endpoint', e.target.value)}
                  placeholder="https://cloud.appwrite.io/v1"
                  className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] border border-transparent focus:border-[var(--accent-primary)] dark:focus:border-[var(--accent-primary)] outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] dark:text-[var(--text-secondary)] mb-1.5">
                  Project ID
                </label>
                <input
                  type="text"
                  required
                  value={draft.projectId}
                  onChange={(e) => update('projectId', e.target.value)}
                  placeholder="e.g. 67a1b2c3d4e5"
                  className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] border border-transparent focus:border-[var(--accent-primary)] dark:focus:border-[var(--accent-primary)] outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] dark:text-[var(--text-secondary)] mb-1.5">
                  Database ID
                </label>
                <input
                  type="text"
                  value={draft.databaseId}
                  onChange={(e) => update('databaseId', e.target.value)}
                  placeholder="relay_chat"
                  className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] border border-transparent focus:border-[var(--accent-primary)] dark:focus:border-[var(--accent-primary)] outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] dark:text-[var(--text-secondary)] mb-1.5">
                  Profiles Table ID
                </label>
                <input
                  type="text"
                  value={draft.profilesCollectionId}
                  onChange={(e) => update('profilesCollectionId', e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] border border-transparent focus:border-[var(--accent-primary)] dark:focus:border-[var(--accent-primary)] outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] dark:text-[var(--text-secondary)] mb-1.5">
                  Messages Table ID
                </label>
                <input
                  type="text"
                  value={draft.messagesCollectionId}
                  onChange={(e) => update('messagesCollectionId', e.target.value)}
                  placeholder="6b2d5a49001c82a4b494"
                  className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] border border-transparent focus:border-[var(--accent-primary)] dark:focus:border-[var(--accent-primary)] outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] dark:text-[var(--text-secondary)] mb-1.5">
                  Conversations Table ID (optional)
                </label>
                <input
                  type="text"
                  value={draft.conversationsCollectionId}
                  onChange={(e) => update('conversationsCollectionId', e.target.value)}
                  placeholder="6b2d6892001eb8bfdba2"
                  className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] border border-transparent focus:border-[var(--accent-primary)] dark:focus:border-[var(--accent-primary)] outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] dark:text-[var(--text-secondary)] mb-1.5">
                  Storage Bucket ID (optional)
                </label>
                <input
                  type="text"
                  value={draft.bucketId}
                  onChange={(e) => update('bucketId', e.target.value)}
                  placeholder="6b2d557a001d554f528c"
                  className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] border border-transparent focus:border-[var(--accent-primary)] dark:focus:border-[var(--accent-primary)] outline-none"
                />
              </div>
            </div>

            {status && (
              <div
                className={`flex items-start gap-2.5 rounded-lg px-3.5 py-2.5 text-xs ${
                  status.ok
                    ? 'bg-[var(--accent-soft)] text-[#005C4B] dark:bg-[var(--accent-soft)] dark:text-[#7CE8CC]'
                    : 'bg-red-500/10 text-red-700 dark:text-red-300'
                }`}
              >
                {status.ok ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                )}
                <span>{status.message}</span>
              </div>
            )}

            <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] dark:border-white/[0.08]">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleTest}
                  disabled={testing}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg border border-[#D1D7DB] dark:border-white/[0.1] text-[var(--text-primary)] dark:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  {testing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Test connection
                </button>
                {activeMode === 'appwrite' && (
                  <button
                    type="button"
                    onClick={handleReset}
                    className="px-3 py-2 text-xs font-medium rounded-lg text-[var(--text-muted)] dark:text-[var(--text-secondary)] hover:text-red-600 dark:hover:text-red-400 transition-colors whitespace-nowrap"
                  >
                    Switch to local room
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium rounded-lg text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium rounded-lg bg-[var(--accent-primary)] hover:opacity-90 dark:bg-[var(--accent-primary)] dark:hover:opacity-90 text-white dark:text-[var(--accent-primary-ink)] transition-colors whitespace-nowrap"
                >
                  Save & connect
                </button>
              </div>
            </div>
          </form>
        ) : (
          <div className="flex-1 overflow-y-auto relay-scroll p-6 space-y-5">
            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)]">
                  1. One-command provisioning script
                </h3>
                <button
                  type="button"
                  onClick={() => copyText(cliCommand, 'cmd')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-primary)] dark:text-[var(--accent-primary)] hover:underline"
                >
                  {copiedCmd ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedCmd ? 'Copied' : 'Copy command'}
                </button>
              </div>
              <pre className="p-3.5 rounded-xl bg-[var(--bg-elevated)] dark:bg-[var(--bg-canvas)] text-xs font-mono text-[var(--text-primary)] dark:text-[var(--text-primary)] overflow-x-auto leading-relaxed">
                {cliCommand}
              </pre>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)]">
                  2. Environment variables (.env.local)
                </h3>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => copyText(envSnippet, 'env')}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-primary)] dark:text-[var(--accent-primary)] hover:underline"
                  >
                    {copiedEnv ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedEnv ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    onClick={downloadEnv}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-primary)] dark:text-[var(--accent-primary)] hover:underline"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </button>
                </div>
              </div>
              <pre className="p-3.5 rounded-xl bg-[var(--bg-elevated)] dark:bg-[var(--bg-canvas)] text-xs font-mono text-[var(--text-primary)] dark:text-[var(--text-primary)] overflow-x-auto leading-relaxed">
                {envSnippet}
              </pre>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)] mb-2.5">
                3. Required collections & storage bucket
              </h3>
              <div className="divide-y divide-[#E9EDEF] dark:divide-[#222E35] border border-[var(--border-subtle)] dark:border-white/[0.08] rounded-xl overflow-hidden">
                {SCHEMA_SUMMARY.map((item) => (
                  <div key={item.name} className="p-3.5 bg-[#F9FAFB] dark:bg-[#0E181E]">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-mono text-xs font-semibold text-[var(--accent-primary)] dark:text-[var(--accent-primary)]">
                        {item.name}
                      </span>
                      <span className="text-[11px] font-mono text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                        {item.indexes}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--text-secondary)] dark:text-[var(--text-secondary)] leading-relaxed font-mono">
                      {item.attributes}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
