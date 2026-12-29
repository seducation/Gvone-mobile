import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowLeftRight, Check, Database, Loader2, LogOut, Star, UserPlus, X } from 'lucide-react';
import { formatSidebarTimestamp } from '../lib/appwriteConfig';
import type { SavedProfileEntry } from '../lib/savedProfiles';
import type { ChatMessage, ChatUser, TransportMode } from '../types/chat';
import { Avatar } from './Avatar';

interface ProfileDrawerProps {
  open: boolean;
  view: 'profile' | 'starred';
  user: ChatUser;
  mode: TransportMode;
  projectId: string;
  starredMessages: ChatMessage[];
  savedProfiles: SavedProfileEntry[];
  switchingProfileId?: string | null;
  onClose: () => void;
  onUpdateProfile: (name: string, about: string) => Promise<void>;
  onSwitchProfile: (profile: SavedProfileEntry) => Promise<void>;
  onAddAccount: () => Promise<void>;
  onRemoveSavedProfile: (profileId: string) => void;
  onJumpToMessage: (conversationId: string, messageId: string) => void;
  onOpenSetup: () => void;
  onSignOut: () => Promise<void>;
}

export function ProfileDrawer({
  open,
  view,
  user,
  mode,
  projectId,
  starredMessages,
  savedProfiles,
  switchingProfileId = null,
  onClose,
  onUpdateProfile,
  onSwitchProfile,
  onAddAccount,
  onRemoveSavedProfile,
  onJumpToMessage,
  onOpenSetup,
  onSignOut,
}: ProfileDrawerProps) {
  const [name, setName] = useState(user.name);
  const [about, setAbout] = useState(user.about);
  const [saving, setSaving] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);

  useEffect(() => {
    setName(user.name);
    setAbout(user.about);
  }, [user.name, user.about, open]);

  if (!open) return null;

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onUpdateProfile(name.trim() || user.name, about.trim() || 'Available on Gvone');
      setSavedFlag(true);
      setTimeout(() => setSavedFlag(false), 1800);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="panel-enter absolute inset-0 z-30 flex flex-col bg-[var(--bg-surface)]">
      <div className="h-[60px] px-4 flex items-center gap-3 bg-[var(--accent-primary)] dark:bg-[var(--bg-elevated)] text-white shrink-0">
        <button
          type="button"
          onClick={onClose}
          className="h-9 w-9 rounded-full flex items-center justify-center hover:bg-white/10 transition-colors"
          aria-label="Back"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h2 className="font-display font-semibold text-base">
          {view === 'starred' ? 'Starred messages' : 'Profile'}
        </h2>
      </div>

      {view === 'starred' ? (
        <div className="flex-1 overflow-y-auto relay-scroll divide-y divide-[var(--border-subtle)] dark:divide-white/[0.06]">
          {starredMessages.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Star className="h-8 w-8 mx-auto text-[#AEB6BC] dark:text-[#4B5A63]" />
              <p className="text-sm font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)]">
                No starred messages
              </p>
              <p className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                Star any message in a chat to keep it handy here.
              </p>
            </div>
          ) : (
            starredMessages.map((msg) => (
              <button
                key={msg.id}
                type="button"
                onClick={() => {
                  onJumpToMessage(msg.conversationId, msg.id);
                  onClose();
                }}
                className="w-full px-4 py-3.5 text-left hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] transition-colors space-y-1"
              >
                <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                  <span className="font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate">
                    {msg.senderName}
                  </span>
                  <span className="tabular-nums shrink-0">{formatSidebarTimestamp(msg.createdAt)}</span>
                </div>
                <p className="text-sm text-[var(--text-secondary)] dark:text-[var(--text-secondary)] line-clamp-2">
                  {msg.deleted
                    ? 'This message was deleted'
                    : msg.text || msg.attachment?.name || (msg.type === 'audio' ? 'Voice message' : 'Photo')}
                </p>
              </button>
            ))
          )}
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto relay-scroll p-6 space-y-6">
          <div className="flex flex-col items-center py-2">
            <Avatar name={user.name} seed={user.id} src={user.avatarUrl} size="xl" />
            <p className="mt-3 text-xs font-mono text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
              {[user.phone, user.email].filter(Boolean).join(' · ')}
            </p>
          </div>

          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[var(--accent-primary)] dark:text-[var(--accent-primary)] mb-1.5">
                Display name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] outline-none focus:ring-1 focus:ring-[var(--accent-primary)]/40 dark:focus:ring-[var(--accent-primary)]/40"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--accent-primary)] dark:text-[var(--accent-primary)] mb-1.5">
                About
              </label>
              <input
                type="text"
                value={about}
                onChange={(e) => setAbout(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] outline-none focus:ring-1 focus:ring-[var(--accent-primary)]/40 dark:focus:ring-[var(--accent-primary)]/40"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 rounded-lg bg-[var(--accent-primary)] hover:opacity-90 dark:bg-[var(--accent-primary)] dark:hover:opacity-90 text-white dark:text-[var(--accent-primary-ink)] text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {savedFlag ? (
                <>
                  <Check className="h-4 w-4" />
                  <span>Saved</span>
                </>
              ) : (
                <span>Save profile</span>
              )}
            </button>
          </form>

          {/* Switch Profile */}
          <div className="pt-4 border-t border-[var(--border-subtle)] dark:border-white/[0.08] space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-primary)] dark:text-[var(--accent-primary)]">
                <ArrowLeftRight className="h-3.5 w-3.5" />
                Switch profile
              </span>
              <span className="text-[10.5px] text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                {savedProfiles.length} saved
              </span>
            </div>

            <div className="space-y-1">
              {savedProfiles.map((profile) => {
                const isActive = profile.id === user.id;
                const isSwitching = switchingProfileId === profile.id;
                return (
                  <div
                    key={`${profile.mode}-${profile.id}`}
                    className="px-2.5 py-2 rounded-lg flex items-center gap-2.5 hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] transition-colors"
                  >
                    <button
                      type="button"
                      disabled={isActive || Boolean(switchingProfileId)}
                      onClick={async () => {
                        await onSwitchProfile(profile);
                        onClose();
                      }}
                      className="flex-1 min-w-0 flex items-center gap-2.5 text-left disabled:cursor-default"
                    >
                      <Avatar name={profile.name} seed={profile.id} src={profile.avatarUrl} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate">
                          {profile.name}
                        </div>
                        <div className="text-[10.5px] font-mono text-[var(--text-muted)] dark:text-[var(--text-secondary)] truncate">
                          {profile.phone || profile.email}
                        </div>
                      </div>
                    </button>
                    {isActive ? (
                      <Check className="h-4 w-4 text-[var(--accent-primary)] dark:text-[var(--accent-primary)] shrink-0" />
                    ) : isSwitching ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent-primary)] shrink-0" />
                    ) : (
                      <button
                        type="button"
                        onClick={() => onRemoveSavedProfile(profile.id)}
                        className="h-6 w-6 rounded flex items-center justify-center text-[var(--text-muted)] hover:text-red-500 hover:bg-red-500/10"
                        aria-label={`Remove ${profile.name}`}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}

              <button
                type="button"
                onClick={async () => {
                  onClose();
                  await onAddAccount();
                }}
                className="w-full px-3 py-2 rounded-lg flex items-center gap-2 text-xs font-medium text-[var(--accent-primary)] dark:text-[var(--accent-primary)] hover:bg-[var(--accent-soft)] transition-colors"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>Add or switch account</span>
              </button>
            </div>
          </div>

          <div className="pt-4 border-t border-[var(--border-subtle)] dark:border-white/[0.08] space-y-2">
            <button
              type="button"
              onClick={onOpenSetup}
              className="w-full px-3.5 py-2.5 rounded-lg flex items-center justify-between text-sm text-[var(--text-primary)] dark:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] transition-colors"
            >
              <span className="inline-flex items-center gap-2.5">
                <Database className="h-4 w-4 text-[var(--accent-primary)] dark:text-[var(--accent-primary)]" />
                Backend settings
              </span>
              <span className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] truncate max-w-[120px]">
                {mode === 'appwrite' ? projectId || 'Appwrite' : 'Local WS'}
              </span>
            </button>

            <button
              type="button"
              onClick={onSignOut}
              className="w-full px-3.5 py-2.5 rounded-lg flex items-center gap-2.5 text-sm text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors"
            >
              <LogOut className="h-4 w-4" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
