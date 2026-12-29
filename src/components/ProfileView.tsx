import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowLeftRight,
  Bell,
  Check,
  Database,
  Grid3X3,
  Heart,
  ImagePlus,
  LayoutList,
  Loader2,
  LogOut,
  Palette,
  Plus,
  Settings,
  UserPen,
  UserPlus,
  Volume2,
  X,
} from 'lucide-react';
import { isLikelyStandaloneIOS, type NotificationPrefs } from '../lib/notifications';
import type { SavedProfileEntry } from '../lib/savedProfiles';
import { getThemePreset, type ThemeId } from '../lib/themes';
import type { ChatUser, ProfilePost, TransportMode } from '../types/chat';
import { Avatar } from './Avatar';
import { PostCard } from './PostCard';
import { PWAInstallButton } from './PWAInstallButton';
import { ThemeGrid } from './ThemePicker';
import { toHandle } from './commentText';
import { BACK_PRIORITY, useRegisterBackHandler } from '../hooks/useAndroidBackNavigation';

type ProfileTab = 'posts' | 'edit' | 'settings';

const MAX_POST_IMAGE_BYTES = 10 * 1024 * 1024;

interface ProfileViewProps {
  user: ChatUser;
  mode: TransportMode;
  projectId: string;
  themeId: ThemeId;
  posts: ProfilePost[];
  followingCount: number;
  contactsCount: number;
  savedProfiles: SavedProfileEntry[];
  switchingProfileId?: string | null;
  onSelectTheme: (themeId: ThemeId) => void;
  onUpdateProfile: (name: string, about: string) => Promise<void>;
  onCreatePost: (caption: string, file?: File) => Promise<void>;
  onOpenPost: (post: ProfilePost) => void;
  onToggleLikePost: (postId: string) => void;
  onSwitchProfile: (profile: SavedProfileEntry) => Promise<void>;
  onAddAccount: () => Promise<void>;
  onRemoveSavedProfile: (profileId: string) => void;
  onOpenSetup: () => void;
  notificationPrefs: NotificationPrefs;
  notificationPermission: NotificationPermission | 'unsupported';
  pushSubscribed?: boolean;
  onUpdateNotificationPrefs: (patch: Partial<NotificationPrefs>) => void;
  onToggleDesktopNotifications: () => Promise<void>;
  onTestNotification: () => void;
  onSignOut: () => Promise<void>;
}

export function ProfileView({
  user,
  mode,
  projectId,
  themeId,
  posts,
  followingCount,
  contactsCount,
  savedProfiles,
  switchingProfileId = null,
  onSelectTheme,
  onUpdateProfile,
  onCreatePost,
  onOpenPost,
  onToggleLikePost,
  onSwitchProfile,
  onAddAccount,
  onRemoveSavedProfile,
  onOpenSetup,
  notificationPrefs,
  notificationPermission,
  pushSubscribed = false,
  onUpdateNotificationPrefs,
  onToggleDesktopNotifications,
  onTestNotification,
  onSignOut,
}: ProfileViewProps) {
  const [activeTab, setActiveTab] = useState<ProfileTab>('posts');
  const [postsLayout, setPostsLayout] = useState<'feed' | 'grid'>('feed');
  const [name, setName] = useState(user.name);
  const [about, setAbout] = useState(user.about);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const [composerOpen, setComposerOpen] = useState(false);
  const [caption, setCaption] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useRegisterBackHandler(
    'profile-post-composer',
    composerOpen,
    () => setComposerOpen(false),
    BACK_PRIORITY.COMPOSER
  );
  useRegisterBackHandler(
    'profile-sub-tab',
    activeTab !== 'posts',
    () => setActiveTab('posts'),
    BACK_PRIORITY.SUB_TAB
  );

  const myPosts = useMemo(
    () =>
      posts
        .filter((p) => p.authorId === user.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [posts, user.id]
  );

  useEffect(() => {
    setName(user.name);
    setAbout(user.about);
  }, [user.name, user.about]);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  const handleSubmitProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onUpdateProfile(name.trim() || user.name, about.trim() || 'Available on Gvone');
      setSaved(true);
      setTimeout(() => setSaved(false), 1800);
    } finally {
      setSaving(false);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setPostError('Please select an image file.');
      return;
    }
    if (file.size > MAX_POST_IMAGE_BYTES) {
      setPostError('Image must be 10 MB or smaller.');
      return;
    }
    setPostError(null);
    setSelectedFile(file);
  };

  const handleOpenComposer = () => {
    setActiveTab('posts');
    setComposerOpen(true);
    setPostError(null);
  };

  const handleCloseComposer = () => {
    setComposerOpen(false);
    setCaption('');
    setSelectedFile(null);
    setPostError(null);
  };

  const handleSubmitPost = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = caption.trim();
    if (!trimmed && !selectedFile) {
      setPostError('Add a photo or write something to share.');
      return;
    }
    setPosting(true);
    setPostError(null);
    try {
      await onCreatePost(trimmed, selectedFile || undefined);
      setCaption('');
      setSelectedFile(null);
      setComposerOpen(false);
    } catch (err) {
      setPostError(err instanceof Error ? err.message : 'Could not share post.');
    } finally {
      setPosting(false);
    }
  };

  return (
    <div className="h-full w-full overflow-y-auto relay-scroll bg-[var(--bg-canvas)] font-['Roboto',system-ui,-apple-system,sans-serif] pt-safe pb-nav-safe">
      <div className="max-w-2xl mx-auto px-4 sm:px-8 pt-5 sm:pt-12 space-y-6">
        {/* Profile Header */}
        <header className="space-y-5">
          <div className="flex items-start sm:items-center gap-5 sm:gap-8">
            <div className="shrink-0">
              <Avatar name={user.name} seed={user.id} src={user.avatarUrl} size="xl" />
            </div>

            <div className="flex-1 min-w-0 space-y-3">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-xl sm:text-2xl font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate">
                    {user.name}
                  </h1>
                  <span className="inline-flex items-center px-2 py-[1px] rounded-full bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] text-[12px] font-medium">
                    {toHandle(user.name)}
                  </span>
                </div>
                <p className="text-xs text-[var(--text-secondary)] dark:text-[var(--text-secondary)] truncate">
                  {[user.phone, user.email].filter(Boolean).join(' • ')}
                </p>
              </div>

              {/* Inline Stats */}
              <div className="flex items-center gap-5 sm:gap-7">
                <div>
                  <span className="text-base font-medium tabular-nums text-[var(--text-primary)] dark:text-[var(--text-primary)]">
                    {myPosts.length}
                  </span>{' '}
                  <span className="text-xs text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">
                    {myPosts.length === 1 ? 'post' : 'posts'}
                  </span>
                </div>
                <div>
                  <span className="text-base font-medium tabular-nums text-[var(--text-primary)] dark:text-[var(--text-primary)]">
                    {followingCount}
                  </span>{' '}
                  <span className="text-xs text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">following</span>
                </div>
                <div>
                  <span className="text-base font-medium tabular-nums text-[var(--text-primary)] dark:text-[var(--text-primary)]">
                    {contactsCount}
                  </span>{' '}
                  <span className="text-xs text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">contacts</span>
                </div>
              </div>
            </div>
          </div>

          {user.about && (
            <p className="text-[14px] text-[var(--text-primary)]/85 dark:text-[var(--text-primary)]/90 leading-relaxed">
              {user.about}
            </p>
          )}

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleOpenComposer}
              className="h-9 px-4 rounded-full bg-[var(--text-primary)] text-[var(--bg-canvas)] text-xs font-medium hover:opacity-90 transition-opacity inline-flex items-center gap-1.5"
            >
              <Plus className="h-4 w-4" />
              <span>Post</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('edit')}
              className="h-9 px-4 rounded-full bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] text-xs font-medium hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] transition-colors inline-flex items-center gap-1.5"
            >
              <UserPen className="h-3.5 w-3.5" />
              <span>Edit profile</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className="h-9 px-4 rounded-full bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] text-xs font-medium hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] transition-colors inline-flex items-center gap-1.5"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              <span>Switch profile</span>
            </button>
          </div>
        </header>

        {/* Tab Bar */}
        <nav
          className="flex border-b border-black/[0.08] dark:border-white/[0.1]"
          role="tablist"
          aria-label="Profile sections"
        >
          {(
            [
              { id: 'posts', label: 'Posts', icon: Grid3X3 },
              { id: 'edit', label: 'Edit profile', icon: UserPen },
              { id: 'settings', label: 'Settings', icon: Settings },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(id)}
                className={`flex-1 py-3 flex items-center justify-center gap-1.5 text-[13px] font-medium border-b-2 transition-colors ${
                  active
                    ? 'border-[var(--text-primary)] text-[var(--text-primary)] dark:text-[var(--text-primary)]'
                    : 'border-transparent text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:text-[var(--text-primary)] dark:hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        {/* Posts Tab */}
        {activeTab === 'posts' && (
          <section className="space-y-4">
            {composerOpen && (
              <form
                onSubmit={handleSubmitPost}
                className="panel-enter rounded-2xl bg-[var(--bg-surface)] border border-black/[0.08] dark:border-white/[0.1] p-4 sm:p-5 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center px-2 py-[1px] rounded-full bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] text-[12.5px] font-medium">
                    {toHandle(user.name)}
                  </span>
                  <button
                    type="button"
                    onClick={handleCloseComposer}
                    className="h-7 w-7 rounded-full flex items-center justify-center text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:bg-black/[0.06] dark:hover:bg-white/[0.1] transition-colors"
                    aria-label="Close composer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {previewUrl && (
                  <div className="relative rounded-xl overflow-hidden bg-black/5 dark:bg-black/40 max-h-80 flex items-center justify-center">
                    <img
                      src={previewUrl}
                      alt="Selected preview"
                      className="w-full max-h-80 object-contain"
                    />
                    <button
                      type="button"
                      onClick={() => setSelectedFile(null)}
                      className="absolute top-2.5 right-2.5 h-8 w-8 rounded-full bg-black/70 hover:bg-black/85 text-white flex items-center justify-center transition-colors"
                      aria-label="Remove image"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )}

                <textarea
                  rows={3}
                  maxLength={1000}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Write a caption or share a thought..."
                  className="w-full px-3.5 py-2.5 text-[14px] rounded-xl bg-[var(--bg-canvas)] border border-black/[0.08] dark:border-white/[0.1] text-[var(--text-primary)] dark:text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] dark:placeholder:text-[var(--text-secondary)] outline-none focus:border-[var(--accent-primary)] dark:focus:border-[var(--accent-primary)] resize-none"
                />

                {postError && (
                  <p className="text-xs text-red-600 dark:text-red-400">{postError}</p>
                )}

                <div className="flex items-center justify-between gap-3">
                  <div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="h-9 px-3.5 rounded-full bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                    >
                      <ImagePlus className="h-4 w-4 text-[var(--accent-primary)] dark:text-[var(--accent-primary)]" />
                      <span>{selectedFile ? 'Change photo' : 'Add photo'}</span>
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={posting || (!caption.trim() && !selectedFile)}
                    className="h-9 px-5 rounded-full bg-[var(--accent-primary)] hover:opacity-90 dark:bg-[var(--accent-primary)] text-white dark:text-[var(--accent-primary-ink)] text-xs font-medium inline-flex items-center gap-1.5 transition-opacity disabled:opacity-45"
                  >
                    {posting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>{posting ? 'Sharing...' : 'Post'}</span>
                  </button>
                </div>
              </form>
            )}

            {myPosts.length === 0 ? (
              <div className="py-14 px-6 text-center space-y-3 border-b border-black/[0.06] dark:border-white/[0.08]">
                <div className="mx-auto h-12 w-12 rounded-full bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] flex items-center justify-center text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">
                  <ImagePlus className="h-5 w-5" />
                </div>
                <p className="text-sm font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)]">
                  Share your first post
                </p>
                <p className="text-xs text-[var(--text-secondary)] dark:text-[var(--text-secondary)] max-w-xs mx-auto leading-relaxed">
                  Post photos or short updates straight to your profile for your contacts to see and like.
                </p>
                {!composerOpen && (
                  <button
                    type="button"
                    onClick={handleOpenComposer}
                    className="mt-1 h-9 px-4 rounded-full bg-[var(--text-primary)] text-[var(--bg-canvas)] text-xs font-medium hover:opacity-90 transition-opacity inline-flex items-center gap-1.5"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Create post</span>
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="flex items-center justify-end gap-1">
                  <button
                    type="button"
                    onClick={() => setPostsLayout('feed')}
                    aria-pressed={postsLayout === 'feed'}
                    className={`h-8 px-2.5 rounded-full text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                      postsLayout === 'feed'
                        ? 'bg-[#0F0F0F] dark:bg-[var(--bg-elevated)] text-white dark:text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'
                    }`}
                  >
                    <LayoutList className="h-3.5 w-3.5" />
                    <span>Feed</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPostsLayout('grid')}
                    aria-pressed={postsLayout === 'grid'}
                    className={`h-8 px-2.5 rounded-full text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                      postsLayout === 'grid'
                        ? 'bg-[#0F0F0F] dark:bg-[var(--bg-elevated)] text-white dark:text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'
                    }`}
                  >
                    <Grid3X3 className="h-3.5 w-3.5" />
                    <span>Grid</span>
                  </button>
                </div>

                {postsLayout === 'feed' ? (
                  <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                    {myPosts.map((post) => (
                      <PostCard
                        key={post.id}
                        post={post}
                        author={user}
                        currentUserId={user.id}
                        onOpenPost={onOpenPost}
                        onToggleLike={onToggleLikePost}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5">
                    {myPosts.map((post) => {
                      const hasMedia = Boolean(post.media?.url);
                      const liked = post.likes.includes(user.id);
                      return (
                        <div
                          key={post.id}
                          onClick={() => onOpenPost(post)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onOpenPost(post);
                            }
                          }}
                          role="button"
                          tabIndex={0}
                          className="group relative aspect-square rounded-lg sm:rounded-xl overflow-hidden bg-[var(--bg-elevated)] dark:bg-[var(--bg-surface)] border border-black/[0.06] dark:border-white/[0.08] cursor-pointer focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/40"
                        >
                          {hasMedia ? (
                            <img
                              src={post.media!.url}
                              alt={post.caption || post.media!.name || 'Post'}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                            />
                          ) : (
                            <div className="h-full w-full p-3 sm:p-4 flex items-center justify-center bg-[var(--bg-elevated)] dark:bg-[var(--bg-surface)] text-center">
                              <p className="text-[11px] sm:text-xs font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)] line-clamp-5 leading-snug">
                                {post.caption}
                              </p>
                            </div>
                          )}

                          {/* Hover overlay with likes & caption preview */}
                          <div className="absolute inset-0 bg-black/0 group-hover:bg-black/45 transition-colors flex flex-col items-center justify-center gap-1.5 p-2 opacity-0 group-hover:opacity-100">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleLikePost(post.id);
                              }}
                              className="inline-flex items-center gap-1 text-white text-xs font-medium"
                              aria-label={liked ? 'Unlike post' : 'Like post'}
                            >
                              <Heart className={`h-4 w-4 ${liked ? 'fill-[#FF0033] text-[#FF0033]' : ''}`} />
                              <span className="tabular-nums">{post.likes.length}</span>
                            </button>
                            {hasMedia && post.caption && (
                              <p className="text-[10px] text-white/90 text-center line-clamp-2 max-w-full">
                                {post.caption}
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </section>
        )}

        {/* Edit Profile Tab */}
        {activeTab === 'edit' && (
          <form
            onSubmit={handleSubmitProfile}
            className="rounded-2xl bg-[var(--bg-surface)] border border-black/[0.08] dark:border-white/[0.08] p-6 space-y-4"
          >
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] dark:text-[var(--text-secondary)] mb-1.5">
                Display name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-[var(--bg-canvas)] border border-black/[0.08] dark:border-white/[0.1] text-[var(--text-primary)] dark:text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)] dark:focus:border-[var(--accent-primary)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] dark:text-[var(--text-secondary)] mb-1.5">
                About / Bio
              </label>
              <input
                type="text"
                value={about}
                onChange={(e) => setAbout(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-[var(--bg-canvas)] border border-black/[0.08] dark:border-white/[0.1] text-[var(--text-primary)] dark:text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)] dark:focus:border-[var(--accent-primary)]"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 rounded-full bg-[var(--accent-primary)] dark:bg-[var(--accent-primary)] text-white dark:text-[var(--accent-primary-ink)] text-sm font-medium hover:opacity-90 transition-opacity inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {saved ? (
                <>
                  <Check className="h-4 w-4" />
                  <span>Saved</span>
                </>
              ) : (
                <span>Save profile</span>
              )}
            </button>
          </form>
        )}

        {/* Settings Tab (includes Switch Profile) */}
        {activeTab === 'settings' && (
          <div className="space-y-5">
            <PWAInstallButton className="w-full h-11 px-4 rounded-2xl bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] hover:opacity-90 transition-opacity flex items-center justify-center gap-2 text-sm font-semibold shadow-sm" />
            <section className="rounded-2xl bg-[var(--bg-surface)] border border-black/[0.08] dark:border-white/[0.08] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 text-sm font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)]">
                  <ArrowLeftRight className="h-4 w-4 text-[var(--accent-primary)] dark:text-[var(--accent-primary)]" />
                  <span>Switch profile</span>
                </div>
                <span className="text-[11px] text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">
                  {mode === 'local' ? 'Instant switch' : 'Password / OTP required'}
                </span>
              </div>

              <div className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
                {savedProfiles.map((profile) => {
                  const isActive = profile.id === user.id;
                  const isSwitching = switchingProfileId === profile.id;
                  return (
                    <div
                      key={`${profile.mode}-${profile.id}`}
                      className="px-4 py-3 flex items-center gap-3 hover:bg-black/[0.03] dark:hover:bg-white/[0.04] transition-colors"
                    >
                      <button
                        type="button"
                        disabled={isActive || Boolean(switchingProfileId)}
                        onClick={() => onSwitchProfile(profile)}
                        className="flex-1 min-w-0 flex items-center gap-3 text-left disabled:cursor-default"
                      >
                        <Avatar name={profile.name} seed={profile.id} src={profile.avatarUrl} size="sm" />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate">
                            {profile.name}
                          </div>
                          <div className="text-[11px] text-[var(--text-secondary)] dark:text-[var(--text-secondary)] truncate tabular-nums">
                            {profile.phone || profile.email}
                          </div>
                        </div>
                      </button>

                      {isActive ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--accent-soft)] dark:bg-[var(--accent-soft)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)] text-[11px] font-medium shrink-0">
                          <Check className="h-3 w-3" />
                          Active
                        </span>
                      ) : isSwitching ? (
                        <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-primary)] dark:text-[var(--accent-primary)] shrink-0" />
                      ) : (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => onSwitchProfile(profile)}
                            className="h-7 px-2.5 rounded-full bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] text-[11px] font-medium transition-colors"
                          >
                            Switch
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveSavedProfile(profile.id)}
                            className="h-7 w-7 rounded-full flex items-center justify-center text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:text-red-500 hover:bg-red-500/10 transition-colors"
                            title="Remove saved profile"
                            aria-label={`Remove ${profile.name}`}
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}

                <button
                  type="button"
                  onClick={onAddAccount}
                  className="w-full px-5 py-3.5 flex items-center gap-3 text-sm font-medium text-[var(--accent-primary)] dark:text-[var(--accent-primary)] hover:bg-black/[0.03] dark:hover:bg-white/[0.04] transition-colors"
                >
                  <UserPlus className="h-4 w-4" />
                  <span>Add or sign in to another profile</span>
                </button>
              </div>
            </section>

            <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 text-sm font-medium text-[var(--text-primary)]">
                  <Bell className="h-4 w-4 text-[var(--accent-primary)]" />
                  <span>Chat notifications</span>
                </div>
                <button
                  type="button"
                  onClick={onTestNotification}
                  className="h-7 px-3 rounded-full bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors"
                >
                  <Volume2 className="h-3 w-3 text-[var(--accent-primary)]" />
                  <span>Test alert</span>
                </button>
              </div>

              <div className="divide-y divide-[var(--border-subtle)]">
                <button
                  type="button"
                  role="switch"
                  aria-checked={notificationPrefs.enabled}
                  onClick={() => onUpdateNotificationPrefs({ enabled: !notificationPrefs.enabled })}
                  className="w-full px-5 py-3.5 flex items-center justify-between gap-4 text-left hover:bg-black/[0.03] dark:hover:bg-white/[0.04] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[var(--text-primary)]">Message alerts</div>
                    <div className="text-[11.5px] text-[var(--text-secondary)]">
                      Show pop-up banner when a chat message arrives
                    </div>
                  </div>
                  <span
                    className={`relative h-5 w-9 rounded-full shrink-0 transition-colors ${
                      notificationPrefs.enabled ? 'bg-[var(--accent-primary)]' : 'bg-[var(--bg-elevated)] border border-[var(--border-subtle)]'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
                        notificationPrefs.enabled ? 'translate-x-4' : 'translate-x-0.5'
                      }`}
                    />
                  </span>
                </button>

                <button
                  type="button"
                  role="switch"
                  aria-checked={notificationPrefs.sound}
                  onClick={() => onUpdateNotificationPrefs({ sound: !notificationPrefs.sound })}
                  className="w-full px-5 py-3.5 flex items-center justify-between gap-4 text-left hover:bg-black/[0.03] dark:hover:bg-white/[0.04] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[var(--text-primary)]">Alert sound</div>
                    <div className="text-[11.5px] text-[var(--text-secondary)]">
                      Play a subtle chime for incoming chat messages
                    </div>
                  </div>
                  <span
                    className={`relative h-5 w-9 rounded-full shrink-0 transition-colors ${
                      notificationPrefs.sound ? 'bg-[var(--accent-primary)]' : 'bg-[var(--bg-elevated)] border border-[var(--border-subtle)]'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
                        notificationPrefs.sound ? 'translate-x-4' : 'translate-x-0.5'
                      }`}
                    />
                  </span>
                </button>

                <button
                  type="button"
                  role="switch"
                  aria-checked={notificationPrefs.previews}
                  onClick={() => onUpdateNotificationPrefs({ previews: !notificationPrefs.previews })}
                  className="w-full px-5 py-3.5 flex items-center justify-between gap-4 text-left hover:bg-black/[0.03] dark:hover:bg-white/[0.04] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[var(--text-primary)]">Show message preview</div>
                    <div className="text-[11.5px] text-[var(--text-secondary)]">
                      Display sender text inside incoming chat alerts
                    </div>
                  </div>
                  <span
                    className={`relative h-5 w-9 rounded-full shrink-0 transition-colors ${
                      notificationPrefs.previews ? 'bg-[var(--accent-primary)]' : 'bg-[var(--bg-elevated)] border border-[var(--border-subtle)]'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
                        notificationPrefs.previews ? 'translate-x-4' : 'translate-x-0.5'
                      }`}
                    />
                  </span>
                </button>

                <button
                  type="button"
                  role="switch"
                  aria-checked={notificationPrefs.desktop && notificationPermission === 'granted'}
                  onClick={() => {
                    onToggleDesktopNotifications().catch(() => {});
                  }}
                  className="w-full px-5 py-3.5 flex items-center justify-between gap-4 text-left hover:bg-black/[0.03] dark:hover:bg-white/[0.04] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[var(--text-primary)]">Phone & desktop pop-up alerts</div>
                    <div className="text-[11.5px] text-[var(--text-secondary)]">
                      {notificationPermission === 'unsupported'
                        ? isLikelyStandaloneIOS()
                          ? 'On iPhone/iPad: Share → Add to Home Screen to enable alerts'
                          : 'Not supported in this browser window'
                        : notificationPermission === 'denied'
                          ? 'Blocked in browser/phone site settings'
                          : notificationPrefs.desktop && notificationPermission === 'granted'
                            ? pushSubscribed
                              ? 'Background push active — wakes phone even when screen is off'
                              : 'Active via service worker (reopen app to register locked-screen push)'
                            : 'Tap to allow background push notifications when phone is off'}
                    </div>
                  </div>
                  <span
                    className={`relative h-5 w-9 rounded-full shrink-0 transition-colors ${
                      notificationPrefs.desktop && notificationPermission === 'granted'
                        ? 'bg-[var(--accent-primary)]'
                        : 'bg-[var(--bg-elevated)] border border-[var(--border-subtle)]'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
                        notificationPrefs.desktop && notificationPermission === 'granted'
                          ? 'translate-x-4'
                          : 'translate-x-0.5'
                      }`}
                    />
                  </span>
                </button>
              </div>
            </section>

            <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 text-sm font-medium text-[var(--text-primary)]">
                  <Palette className="h-4 w-4 text-[var(--accent-primary)]" />
                  <span>Theme</span>
                </div>
                <span className="text-[11px] text-[var(--text-secondary)]">
                  {getThemePreset(themeId).name}
                </span>
              </div>
              <ThemeGrid themeId={themeId} onSelectTheme={onSelectTheme} />
            </section>

            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] overflow-hidden">
              <button
                type="button"
                onClick={onOpenSetup}
                className="w-full px-5 py-3.5 flex items-center justify-between text-sm text-[var(--text-primary)] dark:text-[var(--text-primary)] hover:bg-black/[0.03] dark:hover:bg-white/[0.04] transition-colors"
              >
                <span className="inline-flex items-center gap-3">
                  <Database className="h-4 w-4" />
                  Appwrite settings
                </span>
                <span className="text-xs font-mono text-[var(--text-secondary)] dark:text-[var(--text-secondary)] truncate max-w-[140px]">
                  {mode === 'appwrite' ? projectId : 'Local WS'}
                </span>
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="w-full px-5 py-3.5 flex items-center gap-3 text-sm text-red-600 dark:text-red-400 hover:bg-red-500/5 transition-colors"
              >
                <LogOut className="h-4 w-4" />
                <span>Sign out</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
