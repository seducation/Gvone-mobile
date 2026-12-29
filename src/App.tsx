import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { AppwriteSetupModal } from './components/AppwriteSetupModal';
import { AuthScreen } from './components/AuthScreen';
import { CallModal } from './components/CallModal';
import { ChatThread } from './components/ChatThread';
import { useWebRTCCall, type MissedCallAlertInfo } from './hooks/useWebRTCCall';
import {
  BACK_PRIORITY,
  useAndroidBackNavigation,
  useRegisterBackHandler,
} from './hooks/useAndroidBackNavigation';
import { FloatingBottomNav, type NavTab } from './components/FloatingBottomNav';
import { ForwardMessageModal, type ForwardTarget } from './components/ForwardMessageModal';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { HomeView } from './components/HomeView';
import { InfoDrawer } from './components/InfoDrawer';
import { LightboxModal } from './components/LightboxModal';
import { CalendarEventModal } from './components/CalendarEventModal';
import { DatabaseComposerModal } from './components/DatabaseComposerModal';
import { NewChatModal, type CreateBotInput } from './components/NewChatModal';
import { toggleChecklistLine } from './components/NotionBlockRenderer';
import { NotionSidePeekDrawer } from './components/NotionSidePeekDrawer';
import { NotificationAlertStack, type MessageAlertItem } from './components/NotificationAlert';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PollComposerModal } from './components/PollComposerModal';
import { PostModal } from './components/PostModal';
import { ProfileView } from './components/ProfileView';
import { ScheduleMessageModal } from './components/ScheduleMessageModal';
import { Sidebar } from './components/Sidebar';
import { SnapModal } from './components/SnapModal';
import { StatusComposerModal } from './components/StatusComposerModal';
import { StatusViewerModal, type StatusAuthorGroup } from './components/StatusViewerModal';
import { ThreadsDrawer } from './components/ThreadsDrawer';
import { ThreadsView } from './components/ThreadsView';
import { WikiTreeDrawer } from './components/WikiTreeDrawer';
import { WorkspaceHubModal } from './components/WorkspaceHubModal';
import { createAppwriteAdapter } from './lib/appwriteAdapter';
import {
  clearOfflineSnapshot,
  getOfflineScope,
  isNetworkError,
  loadOfflineSnapshot,
  mergeMessagesWithOutbox,
  saveOfflineSnapshot,
  type OfflineOutboxMessage,
} from './lib/offlineCache';
import {
  buildPageExcerpt,
  buildWikiIndex,
  loadWikiStore,
  msgPageId,
  parseWikiLinks,
  resolveWikiLink,
  saveWikiStore,
  stripWikiPrefix,
  wikiPageId,
  wouldCreateCycle,
  type CustomWikiPage,
  type WikiPageRecord,
  type WikiStoreState,
} from './lib/wikiLinks';
import {
  getBotConfig,
  getConversationDisplay,
  getRssFeedUrl,
  getThreadParentId,
  isAppwriteConfigured,
  isBotConversation,
  isRssConversation,
  loadAppwriteConfig,
  makeThreadDirectKey,
  serializeBotConfig,
} from './lib/appwriteConfig';
import {
  applyThemeToDocument,
  loadStoredThemeId,
  saveStoredThemeId,
  type ThemeId,
} from './lib/themes';
import {
  fetchMcpTools,
  isBotKeyRemembered,
  loadBotKey,
  loadBotRouterKey,
  loadCachedMcpTools,
  removeBotKey,
  saveBotKey,
  saveBotRouterKey,
  saveCachedMcpTools,
  sendBotChat,
} from './lib/botClient';
import type { ChatAdapter } from './lib/chatAdapter';
import { createLocalWsAdapter } from './lib/localWsAdapter';
import {
  formatMessageAlertPreview,
  getNotificationPermission,
  isConversationMuted,
  loadNotificationPrefs,
  notifyRecipientsViaServerPush,
  playMessageAlertSound,
  requestNotificationPermission,
  saveNotificationPrefs,
  sendServerTestPush,
  showSystemMessageNotification,
  syncPushSubscription,
  triggerNotificationVibration,
  unlockNotificationAudio,
  unsubscribePushDevice,
  updateDocumentTitleUnread,
  type NotificationPrefs,
} from './lib/notifications';
import {
  loadCalendarEvents,
  loadThreadOrders,
  loadThreadSortModes,
  mergeDatabaseChanges,
  parseChecklistTasksFromMessage,
  saveCalendarEvents,
  saveThreadOrders,
  saveThreadSortModes,
  type ChatSortMode,
} from './lib/productivity';
import { fetchRssFeed, type FetchedRssItem } from './lib/rssClient';
import {
  loadSavedProfiles,
  rememberProfile,
  removeSavedProfile,
  type SavedProfileEntry,
} from './lib/savedProfiles';
import type {
  AppwriteConfig,
  CalendarEvent,
  CallSignalSummary,
  CallType,
  ChatConversation,
  ChatMessage,
  ChatUser,
  McpToolSummary,
  DatabaseMeta,
  PollMeta,
  ProfilePost,
  RelayCallSignalEnvelope,
  ScheduledMessage,
  StatusBgKey,
  TransportMode,
  TypingState,
  UserStatus,
} from './types/chat';

function generateClientId(): string {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 28);
}

export default function App() {
  const [themeId, setThemeId] = useState<ThemeId>(() => loadStoredThemeId());
  const [config, setConfig] = useState<AppwriteConfig>(() => loadAppwriteConfig());
  const appwriteReady = isAppwriteConfigured(config);
  const [mode, setMode] = useState<TransportMode>(() => (isAppwriteConfigured(loadAppwriteConfig()) ? 'appwrite' : 'local'));

  const [booting, setBooting] = useState(true);
  const [connected, setConnected] = useState(false);
  const [currentUser, setCurrentUser] = useState<ChatUser | null>(null);
  const [profiles, setProfiles] = useState<ChatUser[]>([]);
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [chatOriginTab, setChatOriginTab] = useState<NavTab | null>(null);
  const [typingMap, setTypingMap] = useState<Record<string, TypingState[]>>({});

  const [setupOpen, setSetupOpen] = useState(false);
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [threadsOpen, setThreadsOpen] = useState(false);
  const [followedThreadIds, setFollowedThreadIds] = useState<string[]>([]);
  const [threadSortModes, setThreadSortModes] = useState<Record<string, ChatSortMode>>({});
  const [threadOrders, setThreadOrders] = useState<Record<string, string[]>>({});
  const [profilePosts, setProfilePosts] = useState<ProfilePost[]>([]);
  const [activePostModalId, setActivePostModalId] = useState<string | null>(null);
  const [statuses, setStatuses] = useState<UserStatus[]>([]);
  const [statusComposerOpen, setStatusComposerOpen] = useState(false);
  const [statusViewerAuthorId, setStatusViewerAuthorId] = useState<string | null>(null);
  const [scheduledMessages, setScheduledMessages] = useState<ScheduledMessage[]>([]);
  const [pollModalOpen, setPollModalOpen] = useState(false);
  const [databaseModalOpen, setDatabaseModalOpen] = useState(false);
  const [sidePeekMessageId, setSidePeekMessageId] = useState<string | null>(null);
  const [sidePeekWikiPageId, setSidePeekWikiPageId] = useState<string | null>(null);
  const [wikiOpen, setWikiOpen] = useState(false);
  const [wikiStore, setWikiStore] = useState<WikiStoreState>(() => ({
    customPages: [],
    parentByPageId: {},
    promotedMessageIds: [],
  }));
  const [calendarEvents, setCalendarEvents] = useState<CalendarEvent[]>([]);
  const [calendarEventModal, setCalendarEventModal] = useState<{
    open: boolean;
    initialDate?: string;
    editingEvent: CalendarEvent | null;
  }>({ open: false, editingEvent: null });
  const [workspaceHubOpen, setWorkspaceHubOpen] = useState(false);
  const [threadsSubTabOverride, setThreadsSubTabOverride] = useState<'threads' | 'calendar' | null>(null);
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [scheduleInitialText, setScheduleInitialText] = useState('');
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [forwardingMessage, setForwardingMessage] = useState<ChatMessage | null>(null);
  const [savedProfiles, setSavedProfiles] = useState<SavedProfileEntry[]>(() => loadSavedProfiles(mode));
  const [switchingProfileId, setSwitchingProfileId] = useState<string | null>(null);
  const [authPrefill, setAuthPrefill] = useState<{ email?: string; phone?: string; name?: string } | null>(null);
  const [lightbox, setLightbox] = useState<{ src: string; alt: string } | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [notificationPrefs, setNotificationPrefs] = useState<NotificationPrefs>(() =>
    loadNotificationPrefs()
  );
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => getNotificationPermission());
  const [notifPromptDismissed, setNotifPromptDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('gvone_notif_prompt_dismissed') === '1';
    } catch {
      return false;
    }
  });
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [alertItems, setAlertItems] = useState<MessageAlertItem[]>([]);
  const [keepChatsMap, setKeepChatsMap] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem('relay_keep_chats_v1');
      if (raw) return JSON.parse(raw) as Record<string, boolean>;
    } catch {
      // Ignore
    }
    return {};
  });
  const [snapModal, setSnapModal] = useState<{
    open: boolean;
    mode: 'view' | 'send';
    conversationId: string | null;
    snapMessageId: string | null;
    isReplay: boolean;
    autoStartCamera?: boolean;
    showRecipientPicker?: boolean;
  }>({
    open: false,
    mode: 'send',
    conversationId: null,
    snapMessageId: null,
    isReplay: false,
    autoStartCamera: false,
    showRecipientPicker: false,
  });

  const [syncingRssIds, setSyncingRssIds] = useState<string[]>([]);
  const [botThinkingIds, setBotThinkingIds] = useState<string[]>([]);
  const [botKeyVersion, setBotKeyVersion] = useState(0);
  const [infoInitialTab, setInfoInitialTab] = useState<'grid' | 'settings' | undefined>(undefined);
  const [mcpToolsByConv, setMcpToolsByConv] = useState<Record<string, McpToolSummary[]>>({});
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('relay_sidebar_width'));
      if (Number.isFinite(saved) && saved >= 280 && saved <= 480) return saved;
    } catch {
      // Ignore
    }
    return 356;
  });
  const [isResizingSidebar, setIsResizingSidebar] = useState(false);

  const adapterRef = useRef<ChatAdapter | null>(null);
  const activeConvRef = useRef<string | null>(null);
  const currentUserRef = useRef<ChatUser | null>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  const followedThreadIdsRef = useRef<string[]>([]);
  const prevViewedConvRef = useRef<string | null>(null);
  const lastRssSyncRef = useRef<Map<string, number>>(new Map());
  const syncingRssRef = useRef<Set<string>>(new Set());
  const activeTabRef = useRef<NavTab>('home');
  const conversationsRef = useRef<ChatConversation[]>([]);
  const profilesRef = useRef<ChatUser[]>([]);
  const notificationPrefsRef = useRef<NotificationPrefs>(notificationPrefs);
  const hasBootedRef = useRef(false);
  const seenMessageIdsRef = useRef<Set<string>>(new Set());
  const outboxRef = useRef<OfflineOutboxMessage[]>([]);
  const hydratedFromCacheRef = useRef(false);
  const cacheLoadedRef = useRef(false);
  const isFlushingOutboxRef = useRef(false);
  const profilePostsRef = useRef<ProfilePost[]>([]);
  const statusesRef = useRef<UserStatus[]>([]);
  const scheduledMessagesRef = useRef<ScheduledMessage[]>([]);
  const offlineScopeRef = useRef<string>(getOfflineScope(mode, config.projectId));

  activeConvRef.current = activeConversationId;
  activeTabRef.current = activeTab;
  currentUserRef.current = currentUser;
  messagesRef.current = messages;
  conversationsRef.current = conversations;
  profilesRef.current = profiles;
  followedThreadIdsRef.current = followedThreadIds;
  notificationPrefsRef.current = notificationPrefs;
  profilePostsRef.current = profilePosts;
  statusesRef.current = statuses;
  scheduledMessagesRef.current = scheduledMessages;
  offlineScopeRef.current = getOfflineScope(mode, config.projectId);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const persistOfflineSnapshotNow = useCallback(() => {
    const user = currentUserRef.current;
    if (!user) return;
    saveOfflineSnapshot({
      version: 1,
      scope: offlineScopeRef.current,
      savedAt: new Date().toISOString(),
      user,
      profiles: profilesRef.current,
      conversations: conversationsRef.current,
      messages: messagesRef.current,
      profilePosts: profilePostsRef.current,
      statuses: statusesRef.current,
      scheduledMessages: scheduledMessagesRef.current,
      followedThreadIds: followedThreadIdsRef.current,
      activeConversationId: activeConvRef.current,
      outbox: outboxRef.current,
    }).catch(() => {});
  }, []);

  const flushOfflineOutbox = useCallback(async () => {
    const adapter = adapterRef.current;
    const user = currentUserRef.current;
    if (!adapter || !user || isFlushingOutboxRef.current) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (outboxRef.current.length === 0) return;

    isFlushingOutboxRef.current = true;
    try {
      const snapshotQueue = [...outboxRef.current];
      let sentCount = 0;
      for (const item of snapshotQueue) {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) break;
        if (!currentUserRef.current) break;
        try {
          const confirmed = await adapter.sendMessage({
            id: item.clientId,
            conversationId: item.conversationId,
            text: item.text,
            type: item.type,
            attachment: item.attachment,
            replyToId: item.replyToId,
            replyPreview: item.replyPreview,
            replySenderName: item.replySenderName,
            deleteAfterViewing: item.deleteAfterViewing,
          });
          outboxRef.current = outboxRef.current.filter((q) => q.clientId !== item.clientId);
          setMessages((prev) => {
            const exists = prev.some((m) => m.id === item.clientId || m.id === confirmed.id);
            if (!exists) return [...prev, { ...confirmed, pending: false }];
            return prev.map((m) =>
              m.id === item.clientId || m.id === confirmed.id
                ? { ...confirmed, pending: false }
                : m
            );
          });
          sentCount += 1;
        } catch (err) {
          if (isNetworkError(err)) {
            break;
          }
          // Non-network server rejection: drop from queue so it doesn't loop forever
          outboxRef.current = outboxRef.current.filter((q) => q.clientId !== item.clientId);
          setMessages((prev) => prev.filter((m) => m.id !== item.clientId));
        }
      }
      if (sentCount > 0) {
        persistOfflineSnapshotNow();
        showToast(sentCount === 1 ? 'Queued message sent.' : `${sentCount} queued messages sent.`);
      }
    } finally {
      isFlushingOutboxRef.current = false;
    }
  }, [persistOfflineSnapshotNow, showToast]);

  const startSidebarResize = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      e.preventDefault();
      setIsResizingSidebar(true);
      const startX = e.clientX;
      const startWidth = sidebarWidth;
      const onMove = (ev: MouseEvent) => {
        const next = Math.min(480, Math.max(280, startWidth + (ev.clientX - startX)));
        setSidebarWidth(next);
      };
      const onUp = (ev: MouseEvent) => {
        const finalWidth = Math.min(480, Math.max(280, startWidth + (ev.clientX - startX)));
        setIsResizingSidebar(false);
        try {
          localStorage.setItem('relay_sidebar_width', String(finalWidth));
        } catch {
          // Ignore
        }
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    },
    [sidebarWidth]
  );

  // Sync selected theme onto <html>
  useEffect(() => {
    applyThemeToDocument(themeId);
    saveStoredThemeId(themeId);
  }, [themeId]);

  useEffect(() => {
    setSavedProfiles(loadSavedProfiles(mode));
  }, [mode]);

  useEffect(() => {
    saveNotificationPrefs(notificationPrefs);
  }, [notificationPrefs]);

  // Keep this mobile/desktop device subscribed for real background Web Push alerts
  useEffect(() => {
    const userId = currentUser?.id;
    if (!userId) {
      setPushSubscribed(false);
      return;
    }
    if (notificationPrefs.enabled && notificationPrefs.desktop && notificationPermission === 'granted') {
      syncPushSubscription(userId)
        .then((ok) => setPushSubscribed(ok))
        .catch(() => setPushSubscribed(false));
    } else if (!notificationPrefs.enabled || !notificationPrefs.desktop) {
      setPushSubscribed(false);
      unsubscribePushDevice(userId).catch(() => {});
    }
  }, [currentUser?.id, notificationPrefs.enabled, notificationPrefs.desktop, notificationPermission]);

  // Unlock Web Audio cleanly on first user interaction so incoming chat chimes work
  useEffect(() => {
    const handleUnlock = () => {
      unlockNotificationAudio();
      window.removeEventListener('pointerdown', handleUnlock);
      window.removeEventListener('keydown', handleUnlock);
    };
    window.addEventListener('pointerdown', handleUnlock, { passive: true });
    window.addEventListener('keydown', handleUnlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleUnlock);
      window.removeEventListener('keydown', handleUnlock);
    };
  }, []);

  // Refresh permission state when returning to the app on mobile
  useEffect(() => {
    const syncPerm = () => {
      setNotificationPermission(getNotificationPermission());
    };
    document.addEventListener('visibilitychange', syncPerm);
    window.addEventListener('focus', syncPerm);
    return () => {
      document.removeEventListener('visibilitychange', syncPerm);
      window.removeEventListener('focus', syncPerm);
    };
  }, []);

  const externalCallActionRef = useRef<
    ((action: 'answer' | 'decline' | 'open', callId?: string) => void) | null
  >(null);
  const startCallByConvIdRef = useRef<
    ((conversationId: string, callType: CallType) => void) | null
  >(null);
  const relayCallSignalRef = useRef<((signal: RelayCallSignalEnvelope) => void) | null>(null);

  // Route taps on mobile Service Worker notifications straight to the right chat or call action
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data as {
        type?: string;
        action?: string;
        callId?: string;
        callType?: CallType;
        conversationId?: string;
        messageId?: string;
      } | undefined;
      if (!data?.type) return;

      if (data.type === 'GVONE_CALL_ACTION') {
        if (data.conversationId) {
          setActiveConversationId(data.conversationId);
          setInfoOpen(false);
          setThreadsOpen(false);
          setActiveTab('chat');
        }
        if (data.action === 'callback' && data.conversationId) {
          startCallByConvIdRef.current?.(
            data.conversationId,
            data.callType === 'video' ? 'video' : 'audio'
          );
          return;
        }
        if (data.action === 'answer' || data.action === 'decline' || data.action === 'open') {
          externalCallActionRef.current?.(data.action, data.callId);
        }
        return;
      }

      if (data.type !== 'GVONE_OPEN_CONVERSATION' || !data.conversationId) return;
      setActiveConversationId(data.conversationId);
      setInfoOpen(false);
      setThreadsOpen(false);
      setActiveTab('chat');
      if (data.messageId) {
        setHighlightedMsgId(data.messageId);
        setTimeout(() => {
          setHighlightedMsgId((cur) => (cur === data.messageId ? null : cur));
        }, 1400);
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    };
  }, []);

  // Handle opening the app directly from a mobile notification URL (?chat=...&msg=...&call=...&callAction=...)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const params = new URLSearchParams(window.location.search);
      const chatParam = params.get('chat');
      const msgParam = params.get('msg');
      const callParam = params.get('call');
      const callActionParam = params.get('callAction');
      const callTypeParam = params.get('callType') === 'video' ? 'video' : 'audio';
      let mutated = false;
      if (chatParam) {
        setActiveConversationId(chatParam);
        setActiveTab('chat');
        if (msgParam) setHighlightedMsgId(msgParam);
        params.delete('chat');
        params.delete('msg');
        mutated = true;
      }
      if (callActionParam) {
        if (callActionParam === 'callback' && chatParam) {
          setTimeout(() => {
            startCallByConvIdRef.current?.(chatParam, callTypeParam);
          }, 450);
        } else if (callActionParam === 'answer' || callActionParam === 'decline' || callActionParam === 'open') {
          setTimeout(() => {
            externalCallActionRef.current?.(callActionParam, callParam || undefined);
          }, 200);
        }
        params.delete('call');
        params.delete('callAction');
        params.delete('callType');
        mutated = true;
      }
      if (mutated) {
        const nextQuery = params.toString();
        const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
      }
    } catch {
      // Ignore
    }
  }, []);

  const dismissAlert = useCallback((id: string) => {
    setAlertItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushChatAlert = useCallback((alert: MessageAlertItem) => {
    setAlertItems((prev) => {
      const next = [alert, ...prev.filter((item) => item.id !== alert.id)];
      return next.slice(0, 3);
    });
  }, []);

  const handleUpdateNotificationPrefs = useCallback((patch: Partial<NotificationPrefs>) => {
    setNotificationPrefs((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleToggleNotificationsQuick = useCallback(() => {
    setNotificationPrefs((prev) => {
      const nextEnabled = !prev.enabled;
      showToast(nextEnabled ? 'Chat message alerts enabled.' : 'Chat message alerts silenced.');
      return { ...prev, enabled: nextEnabled };
    });
  }, [showToast]);

  const handleToggleDesktopNotifications = useCallback(async () => {
    const perm = getNotificationPermission();
    setNotificationPermission(perm);
    if (perm === 'unsupported') {
      showToast('Browser desktop notifications are not supported in this window.');
      return;
    }
    if (notificationPrefsRef.current.desktop && perm === 'granted') {
      setNotificationPrefs((prev) => ({ ...prev, desktop: false }));
      showToast('Browser desktop alerts turned off.');
      return;
    }
    if (perm === 'denied') {
      showToast('Notifications are blocked in your browser site settings.');
      return;
    }
    const result = await requestNotificationPermission();
    setNotificationPermission(result);
    if (result === 'granted') {
      setNotificationPrefs((prev) => ({ ...prev, desktop: true }));
      if (currentUserRef.current?.id) {
        syncPushSubscription(currentUserRef.current.id)
          .then((ok) => setPushSubscribed(ok))
          .catch(() => {});
      }
      showToast('Background phone & desktop alerts enabled.');
    } else {
      setNotificationPrefs((prev) => ({ ...prev, desktop: false }));
      showToast('Permission not granted for desktop alerts.');
    }
  }, [showToast]);

  const handleTestNotification = useCallback(() => {
    unlockNotificationAudio();
    const prefs = notificationPrefsRef.current;
    if (prefs.sound) {
      playMessageAlertSound(true);
    }
    triggerNotificationVibration();
    const sampleTitle = 'Gvone Chat';
    const sampleBody = prefs.previews
      ? 'Hey! This is how new chat message alerts will look and sound.'
      : 'New message';
    pushChatAlert({
      id: `test_${Date.now()}`,
      conversationId: activeConvRef.current || '',
      title: sampleTitle,
      senderSeed: 'gvone-test',
      body: sampleBody,
      isTest: true,
      createdAt: Date.now(),
    });
    const myId = currentUserRef.current?.id;
    if (prefs.desktop && getNotificationPermission() === 'granted') {
      if (myId) {
        syncPushSubscription(myId)
          .then(async (ok) => {
            setPushSubscribed(ok);
            const pushed = ok ? await sendServerTestPush(myId, sampleBody) : false;
            if (!pushed) {
              await showSystemMessageNotification({
                title: sampleTitle,
                body: sampleBody,
                tag: 'gvone-test-alert',
              });
            }
          })
          .catch(() => {
            showSystemMessageNotification({
              title: sampleTitle,
              body: sampleBody,
              tag: 'gvone-test-alert',
            }).catch(() => {});
          });
      } else {
        showSystemMessageNotification({
          title: sampleTitle,
          body: sampleBody,
          tag: 'gvone-test-alert',
        }).catch(() => {});
      }
    }
  }, [pushChatAlert]);

  const handleEnableSystemNotificationsFromPrompt = useCallback(async () => {
    unlockNotificationAudio();
    const result = await requestNotificationPermission();
    setNotificationPermission(result);
    if (result === 'granted') {
      setNotificationPrefs((prev) => ({ ...prev, enabled: true, desktop: true }));
      setNotifPromptDismissed(true);
      try {
        localStorage.setItem('gvone_notif_prompt_dismissed', '1');
      } catch {
        // Ignore
      }
      const myId = currentUserRef.current?.id;
      const subscribed = myId ? await syncPushSubscription(myId) : false;
      setPushSubscribed(subscribed);
      showToast(
        subscribed
          ? 'Background push alerts enabled (works while screen is off).'
          : 'Pop-up chat notifications enabled.'
      );
      if (subscribed && myId) {
        sendServerTestPush(myId, 'You will now receive alerts even when your phone is locked.').catch(() => {});
      } else {
        showSystemMessageNotification({
          title: 'Gvone Chat',
          body: 'You will now get pop-up alerts for new chat messages.',
          tag: 'gvone-enabled-alert',
        }).catch(() => {});
      }
    } else if (result === 'denied') {
      showToast('Blocked in browser settings. Enable notifications in site permissions.');
    } else {
      showToast('Pop-up notifications are not supported in this browser window.');
    }
  }, [showToast]);

  const handleDismissNotificationPrompt = useCallback(() => {
    setNotifPromptDismissed(true);
    try {
      localStorage.setItem('gvone_notif_prompt_dismissed', '1');
    } catch {
      // Ignore
    }
  }, []);

  // Periodically clear expired typing indicators
  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      setTypingMap((prev) => {
        let changed = false;
        const next: Record<string, TypingState[]> = {};
        for (const [cid, list] of Object.entries(prev)) {
          const filtered = list.filter((item) => item.expiresAt > now);
          if (filtered.length !== list.length) changed = true;
          if (filtered.length > 0) next[cid] = filtered;
        }
        return changed ? next : prev;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Global Cmd/Ctrl+K shortcut to open Global Search
  useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        if (!currentUserRef.current) return;
        e.preventDefault();
        setGlobalSearchOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, []);

  const applyBootstrap = useCallback(
    (data: {
      user: ChatUser;
      profiles: ChatUser[];
      conversations: ChatConversation[];
      messages: ChatMessage[];
      scheduledMessages?: ScheduledMessage[];
    }) => {
      const mergedMessages = mergeMessagesWithOutbox(
        data.messages,
        outboxRef.current,
        data.user
      );
      setCurrentUser(data.user);
      setProfiles(data.profiles);
      setConversations(data.conversations);
      setMessages(mergedMessages);
      seenMessageIdsRef.current = new Set(mergedMessages.map((m) => m.id));
      hasBootedRef.current = true;
      cacheLoadedRef.current = true;
      setScheduledMessages(
        Array.isArray(data.scheduledMessages)
          ? [...data.scheduledMessages].sort((a, b) => a.sendAt.localeCompare(b.sendAt))
          : []
      );
      setAuthPrefill(null);
      setSavedProfiles(rememberProfile(data.user, mode));
      const localKey = `relay_followed_threads_${mode}_${data.user.id}`;
      try {
        const cached = JSON.parse(localStorage.getItem(localKey) || '[]');
        if (Array.isArray(cached)) setFollowedThreadIds(cached.map(String).filter(Boolean));
      } catch {
        // Ignore
      }
      adapterRef.current
        ?.getFollowedThreadIds?.()
        .then((ids) => {
          setFollowedThreadIds(ids);
          try {
            localStorage.setItem(localKey, JSON.stringify(ids));
          } catch {
            // Ignore
          }
        })
        .catch(() => {});
      adapterRef.current
        ?.listProfilePosts?.()
        .then((list) => {
          setProfilePosts([...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
        })
        .catch(() => {});
      adapterRef.current
        ?.listStatuses?.()
        .then((list) => {
          const now = Date.now();
          setStatuses(
            list
              .filter((s) => new Date(s.expiresAt).getTime() > now)
              .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
          );
        })
        .catch(() => {});
    },
    [mode]
  );

  const attachAdapter = useCallback(
    (nextMode: TransportMode, nextConfig: AppwriteConfig) => {
      adapterRef.current?.disconnect();
      const adapter =
        nextMode === 'appwrite' && isAppwriteConfigured(nextConfig)
          ? createAppwriteAdapter(nextConfig)
          : createLocalWsAdapter();
      adapterRef.current = adapter;

      const unsubscribe = adapter.subscribe({
        onConnectionChange: (isConn) => {
          setConnected(isConn);
          if (isConn && outboxRef.current.length > 0) {
            flushOfflineOutbox().catch(() => {});
          }
        },
        onProfileUpsert: (profile) => {
          setProfiles((prev) => {
            const exists = prev.some((p) => p.id === profile.id);
            if (!exists) return [...prev, profile];
            return prev.map((p) => (p.id === profile.id ? profile : p));
          });
          if (currentUserRef.current?.id === profile.id) {
            setCurrentUser(profile);
          }
        },
        onConversationUpsert: (conv) => {
          setConversations((prev) => {
            const exists = prev.some((c) => c.id === conv.id);
            if (!exists) return [conv, ...prev];
            return prev.map((c) => (c.id === conv.id ? conv : c));
          });
        },
        onConversationCleared: (convId, updatedConv) => {
          setMessages((prev) => prev.filter((m) => m.conversationId !== convId));
          setConversations((prev) => prev.map((c) => (c.id === convId ? updatedConv : c)));
        },
        onMessageCreate: (msg) => {
          const isNewIncomingId = !seenMessageIdsRef.current.has(msg.id);
          seenMessageIdsRef.current.add(msg.id);
          setMessages((prev) => {
            // Idempotent create guard against optimistic duplicates or reconnect races
            if (prev.some((m) => m.id === msg.id)) {
              return prev.map((m) => (m.id === msg.id ? { ...msg, pending: false } : m));
            }
            return [...prev, msg];
          });
          const activeId = activeConvRef.current;
          const myId = currentUserRef.current?.id;
          if (activeId === msg.conversationId && myId && msg.senderId !== myId) {
            adapter.markConversationRead(msg.conversationId).catch(() => {});
          }

          // Trigger real-time chat message alert for new incoming messages
          if (
            isNewIncomingId &&
            hasBootedRef.current &&
            myId &&
            msg.senderId !== myId &&
            !msg.deleted &&
            !syncingRssRef.current.has(msg.conversationId)
          ) {
            const conv = conversationsRef.current.find((c) => c.id === msg.conversationId);
            if (!isConversationMuted(conv, myId)) {
              const isViewingThisChat =
                activeTabRef.current === 'chat' && activeId === msg.conversationId;
              const isTabHidden =
                typeof document !== 'undefined' &&
                (document.hidden || document.visibilityState !== 'visible');
              const prefs = notificationPrefsRef.current;

              if (prefs.enabled && (!isViewingThisChat || isTabHidden)) {
                const map = new Map<string, ChatUser>();
                for (const p of profilesRef.current) map.set(p.id, p);
                if (currentUserRef.current) map.set(currentUserRef.current.id, currentUserRef.current);

                const display = conv
                  ? getConversationDisplay(conv, myId, map)
                  : { title: msg.senderName || 'New message', peer: map.get(msg.senderId) };
                const sender = map.get(msg.senderId);
                const body = formatMessageAlertPreview(msg, prefs.previews);
                const isGroup = Boolean(conv && conv.type === 'group');
                const senderName = sender?.name || msg.senderName || 'Someone';

                if (prefs.sound) {
                  playMessageAlertSound();
                }
                triggerNotificationVibration();

                if (!isViewingThisChat) {
                  pushChatAlert({
                    id: `msg_${msg.id}`,
                    conversationId: msg.conversationId,
                    messageId: msg.id,
                    title: display.title,
                    senderName: isGroup ? senderName : undefined,
                    senderSeed: isGroup ? msg.senderId : conv?.id || msg.senderId,
                    avatarUrl: isGroup ? sender?.avatarUrl : display.peer?.avatarUrl || conv?.avatarUrl,
                    body,
                    isGroup,
                    createdAt: Date.now(),
                  });
                }

                if (prefs.desktop && getNotificationPermission() === 'granted') {
                  showSystemMessageNotification({
                    title: isGroup ? `${display.title} · ${senderName}` : display.title,
                    body,
                    tag: `gvone_conv_${msg.conversationId}`,
                    icon: (isGroup ? sender?.avatarUrl : display.peer?.avatarUrl) || './pwa-192x192.png',
                    conversationId: msg.conversationId,
                    messageId: msg.id,
                    onClick: () => {
                      setActiveConversationId(msg.conversationId);
                      setInfoOpen(false);
                      setThreadsOpen(false);
                      setActiveTab('chat');
                    },
                  }).catch(() => {});
                }
              }
            }
          }
        },
        onMessageUpdate: (msg) => {
          setMessages((prev) => prev.map((m) => (m.id === msg.id ? msg : m)));
        },
        onMessagesRead: (convId, readerId, messageIds) => {
          const idSet = new Set(messageIds);
          setMessages((prev) =>
            prev.map((m) =>
              m.conversationId === convId && idSet.has(m.id) && !m.readBy.includes(readerId)
                ? { ...m, readBy: [...m.readBy, readerId] }
                : m
            )
          );
        },
        onTypingUpdate: (convId, userId, userName, isTyping) => {
          setTypingMap((prev) => {
            const existing = (prev[convId] || []).filter((t) => t.userId !== userId);
            if (!isTyping) {
              if (existing.length === 0) {
                const copy = { ...prev };
                delete copy[convId];
                return copy;
              }
              return { ...prev, [convId]: existing };
            }
            return {
              ...prev,
              [convId]: [...existing, { userId, userName, expiresAt: Date.now() + 3500 }],
            };
          });
        },
        onProfilePostUpsert: (post) => {
          setProfilePosts((prev) => {
            const exists = prev.some((p) => p.id === post.id);
            const next = exists ? prev.map((p) => (p.id === post.id ? post : p)) : [post, ...prev];
            return next.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          });
        },
        onProfilePostDelete: (postId) => {
          setProfilePosts((prev) => prev.filter((p) => p.id !== postId));
          setActivePostModalId((cur) => (cur === postId ? null : cur));
        },
        onStatusUpsert: (status) => {
          if (new Date(status.expiresAt).getTime() <= Date.now()) {
            setStatuses((prev) => prev.filter((s) => s.id !== status.id));
            return;
          }
          setStatuses((prev) => {
            const exists = prev.some((s) => s.id === status.id);
            const next = exists ? prev.map((s) => (s.id === status.id ? status : s)) : [...prev, status];
            return next.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
          });
        },
        onStatusDelete: (statusId) => {
          setStatuses((prev) => prev.filter((s) => s.id !== statusId));
        },
        onScheduledUpsert: (item) => {
          setScheduledMessages((prev) => {
            const exists = prev.some((s) => s.id === item.id);
            const next = exists ? prev.map((s) => (s.id === item.id ? item : s)) : [...prev, item];
            return next.sort((a, b) => a.sendAt.localeCompare(b.sendAt));
          });
        },
        onScheduledDelete: (scheduledId) => {
          setScheduledMessages((prev) => prev.filter((s) => s.id !== scheduledId));
        },
        onCallSignal: (signal) => {
          relayCallSignalRef.current?.(signal);
        },
      });

      let cancelled = false;
      const scope = getOfflineScope(nextMode, nextConfig.projectId);
      hydratedFromCacheRef.current = false;
      cacheLoadedRef.current = false;
      setBooting(true);

      const cacheLoadPromise = loadOfflineSnapshot(scope)
        .then((cached) => {
          if (cancelled) return null;
          if (cached && !hasBootedRef.current) {
            outboxRef.current = cached.outbox || [];
            const hydratedMessages = mergeMessagesWithOutbox(
              cached.messages,
              outboxRef.current,
              cached.user
            );
            const now = Date.now();
            const liveStatuses = cached.statuses
              .filter((s) => new Date(s.expiresAt).getTime() > now)
              .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
            setCurrentUser(cached.user);
            setProfiles(cached.profiles);
            setConversations(cached.conversations);
            setMessages(hydratedMessages);
            setProfilePosts(
              [...cached.profilePosts].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            );
            setStatuses(liveStatuses);
            setScheduledMessages(
              [...cached.scheduledMessages].sort((a, b) => a.sendAt.localeCompare(b.sendAt))
            );
            setFollowedThreadIds(cached.followedThreadIds);
            if (
              cached.activeConversationId &&
              cached.conversations.some((c) => c.id === cached.activeConversationId)
            ) {
              setActiveConversationId(cached.activeConversationId);
            }
            seenMessageIdsRef.current = new Set(hydratedMessages.map((m) => m.id));
            hasBootedRef.current = true;
            hydratedFromCacheRef.current = true;
            setBooting(false);
          }
          cacheLoadedRef.current = true;
          return cached;
        })
        .catch(() => {
          if (!cancelled) cacheLoadedRef.current = true;
          return null;
        });

      adapter
        .restoreSession()
        .then(async (res) => {
          await cacheLoadPromise;
          if (cancelled) return;
          if (res) {
            hydratedFromCacheRef.current = false;
            applyBootstrap(res);
            setConnected(true);
            if (outboxRef.current.length > 0) {
              flushOfflineOutbox().catch(() => {});
            }
          } else {
            outboxRef.current = [];
            hydratedFromCacheRef.current = false;
            hasBootedRef.current = false;
            seenMessageIdsRef.current.clear();
            clearOfflineSnapshot(scope).catch(() => {});
            setCurrentUser(null);
            setProfiles([]);
            setConversations([]);
            setMessages([]);
            setProfilePosts([]);
            setActivePostModalId(null);
            setStatuses([]);
            setScheduledMessages([]);
            setStatusViewerAuthorId(null);
            setStatusComposerOpen(false);
            setActiveConversationId(null);
            setChatOriginTab(null);
            setActiveTab('home');
          }
        })
        .catch(async (err) => {
          await cacheLoadPromise;
          if (cancelled) return;
          setConnected(false);
          // Preserve cached session & chats whenever offline or server is unreachable
          if (hydratedFromCacheRef.current || currentUserRef.current) {
            return;
          }
          if (!isNetworkError(err)) {
            setCurrentUser(null);
          }
        })
        .finally(async () => {
          await cacheLoadPromise;
          if (!cancelled) setBooting(false);
        });

      return () => {
        cancelled = true;
        unsubscribe();
      };
    },
    [applyBootstrap, flushOfflineOutbox]
  );

  useEffect(() => {
    const cleanup = attachAdapter(mode, config);
    return () => {
      cleanup();
      adapterRef.current?.disconnect();
    };
  }, [mode, config, attachAdapter]);

  // Debounced persistent offline snapshot whenever chat/app data changes
  useEffect(() => {
    if (!currentUser || !cacheLoadedRef.current) return;
    const timer = setTimeout(() => {
      persistOfflineSnapshotNow();
    }, 300);
    return () => clearTimeout(timer);
  }, [
    currentUser,
    profiles,
    conversations,
    messages,
    profilePosts,
    statuses,
    scheduledMessages,
    followedThreadIds,
    activeConversationId,
    persistOfflineSnapshotNow,
  ]);

  // Flush snapshot immediately before mobile app/tab is hidden or closed
  useEffect(() => {
    const flushNow = () => {
      if (currentUserRef.current && cacheLoadedRef.current) {
        persistOfflineSnapshotNow();
      }
    };
    const onVisChange = () => {
      if (document.visibilityState === 'hidden') flushNow();
    };
    window.addEventListener('pagehide', flushNow);
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      window.removeEventListener('pagehide', flushNow);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [persistOfflineSnapshotNow]);

  // Auto-resync chats and flush queued messages when network returns
  useEffect(() => {
    const handleOnline = () => {
      const adapter = adapterRef.current;
      if (!adapter || !currentUserRef.current) return;
      adapter
        .restoreSession()
        .then((res) => {
          if (res) {
            hydratedFromCacheRef.current = false;
            applyBootstrap(res);
            setConnected(true);
            flushOfflineOutbox().catch(() => {});
          }
        })
        .catch(() => {
          // Keep cached content visible if backend is still unreachable
        });
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [applyBootstrap, flushOfflineOutbox]);

  // Mark regular chat messages read when switching active conversation (Snaps stay unread until viewed on profile icon)
  useEffect(() => {
    if (!activeConversationId || !currentUser || !adapterRef.current) return;
    const hasUnread = messages.some(
      (m) =>
        m.conversationId === activeConversationId &&
        !m.attachment?.snap?.isSnap &&
        m.senderId !== currentUser.id &&
        !m.readBy.includes(currentUser.id)
    );
    if (hasUnread) {
      adapterRef.current.markConversationRead(activeConversationId).catch(() => {});
    }
  }, [activeConversationId, currentUser, messages]);

  const expireViewedInConversation = useCallback((convId: string) => {
    const userId = currentUserRef.current?.id;
    const adapter = adapterRef.current;
    if (!userId || !adapter) return;
    const toExpire = messagesRef.current.filter(
      (m) =>
        m.conversationId === convId &&
        !m.deleted &&
        m.type === 'text' &&
        !m.attachment?.snap?.isSnap &&
        !m.attachment?.rss?.isRss &&
        !m.attachment?.bot?.isBot &&
        !m.attachment?.poll?.isPoll &&
        !m.attachment?.call?.isCall &&
        !m.pinned &&
        m.deleteAfterViewing !== false &&
        !m.starredBy.includes(userId) &&
        !(m.expiredBy || []).includes(userId) &&
        m.senderId !== userId &&
        m.readBy.includes(userId)
    );
    if (toExpire.length === 0) return;
    const ids = toExpire.map((m) => m.id);
    const idSet = new Set(ids);
    setMessages((prev) =>
      prev.map((m) =>
        idSet.has(m.id)
          ? {
              ...m,
              deleted: true,
              text: '',
              expiredBy: Array.from(new Set([...(m.expiredBy || []), userId])),
            }
          : m
      )
    );
    adapter.expireViewedMessages?.(convId, ids).catch(() => {});
  }, []);

  // Expire viewed text messages immediately when leaving a chat or switching tabs
  useEffect(() => {
    const currentlyViewed = activeTab === 'chat' ? activeConversationId : null;
    const prevViewed = prevViewedConvRef.current;
    if (prevViewed && prevViewed !== currentlyViewed) {
      expireViewedInConversation(prevViewed);
    }
    prevViewedConvRef.current = currentlyViewed;
  }, [activeTab, activeConversationId, expireViewedInConversation]);

  // Best-effort expiry when closing or refreshing the browser tab
  useEffect(() => {
    const handleBeforeUnload = () => {
      const convId = prevViewedConvRef.current;
      if (convId) expireViewedInConversation(convId);
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [expireViewedInConversation]);

  const profilesMap = useMemo(() => {
    const map = new Map<string, ChatUser>();
    for (const p of profiles) map.set(p.id, p);
    if (currentUser) map.set(currentUser.id, currentUser);
    return map;
  }, [profiles, currentUser]);

  const handleCallFinished = useCallback(async (summary: CallSignalSummary) => {
    const adapter = adapterRef.current;
    const me = currentUserRef.current;
    if (!adapter || !me) return;
    const label = summary.callType === 'video' ? 'Video call' : 'Voice call';
    const text =
      summary.status === 'missed'
        ? `Missed ${label.toLowerCase()}`
        : summary.status === 'declined'
        ? `Declined ${label.toLowerCase()}`
        : summary.status === 'canceled'
        ? `Canceled ${label.toLowerCase()}`
        : label;
    try {
      const saved = await adapter.sendMessage({
        id: `call_${summary.callId.replace(/-/g, '').slice(0, 22)}`,
        conversationId: summary.conversationId,
        text,
        type: 'text',
        deleteAfterViewing: false,
        attachment: {
          id: summary.callId,
          name: text,
          mimeType: 'application/json',
          size: 0,
          url: '',
          call: {
            isCall: true,
            callType: summary.callType,
            status: summary.status,
            durationSeconds: summary.durationSeconds,
          },
        },
      });
      setMessages((prev) =>
        prev.some((m) => m.id === saved.id) ? prev : [...prev, saved]
      );
    } catch {
      // Ignore transient call log persistence failures
    }
  }, []);

  const handleMissedCall = useCallback(
    (missed: MissedCallAlertInfo) => {
      const typeLabel = missed.callType === 'video' ? 'video call' : 'voice call';
      pushChatAlert({
        id: `missed_${missed.callId}`,
        conversationId: missed.conversationId,
        title: `Missed ${typeLabel}`,
        senderName: missed.isGroup ? missed.callerName : undefined,
        senderSeed: missed.callerId || missed.conversationId,
        avatarUrl: missed.avatarUrl,
        body: missed.isGroup
          ? `${missed.callerName} called ${missed.title}`
          : `${missed.callerName} tried to call you`,
        isGroup: missed.isGroup,
        isMissedCall: true,
        callType: missed.callType,
        createdAt: Date.now(),
      });
    },
    [pushChatAlert]
  );

  const sendRelayCallSignal = useCallback(async (signal: RelayCallSignalEnvelope) => {
    const adapter = adapterRef.current;
    if (!adapter?.sendCallSignal) return;
    await adapter.sendCallSignal(signal);
  }, []);

  const rtcCall = useWebRTCCall({
    currentUser,
    profilesMap,
    onNotify: showToast,
    onCallFinished: handleCallFinished,
    onMissedCall: handleMissedCall,
    sendRelaySignal: sendRelayCallSignal,
    alertsEnabled: notificationPrefs.enabled,
    soundEnabled: notificationPrefs.sound,
    desktopEnabled: notificationPrefs.desktop,
  });

  externalCallActionRef.current = rtcCall.handleExternalCallAction;
  relayCallSignalRef.current = rtcCall.handleRelaySignal;

  const handleStartCall = useCallback(
    (conv: ChatConversation | null, callType: CallType) => {
      if (!conv || !currentUser) return;
      if (isRssConversation(conv) || isBotConversation(conv)) return;
      const display = getConversationDisplay(conv, currentUser.id, profilesMap);
      const targets = conv.participantIds
        .filter((pid) => pid !== currentUser.id)
        .map((pid) => {
          const p = profilesMap.get(pid);
          return {
            id: pid,
            name: p?.name || 'Contact',
            avatarUrl: p?.avatarUrl,
          };
        });
      if (targets.length === 0) {
        showToast('No other participants in this chat to call.');
        return;
      }
      rtcCall
        .startCall({
          conversationId: conv.id,
          conversationTitle: display.title,
          isGroup: conv.type === 'group',
          callType,
          targetUsers: targets,
        })
        .catch(() => {});
    },
    [currentUser, profilesMap, rtcCall, showToast]
  );

  startCallByConvIdRef.current = (conversationId: string, callType: CallType) => {
    const conv = conversations.find((c) => c.id === conversationId) || null;
    if (conv) {
      handleStartCall(conv, callType);
    }
  };

  const typingByConversation = useMemo(() => {
    const map = new Map<string, TypingState[]>();
    for (const [cid, list] of Object.entries(typingMap)) map.set(cid, list);
    return map;
  }, [typingMap]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) || null,
    [conversations, activeConversationId]
  );

  const activeThreadParent = useMemo(() => {
    if (!activeConversation) return null;
    const parentId = getThreadParentId(activeConversation);
    if (!parentId) return null;
    return conversations.find((c) => c.id === parentId) || null;
  }, [activeConversation, conversations]);

  const threadRootConversation = activeThreadParent || activeConversation;

  const childThreads = useMemo(() => {
    if (!threadRootConversation) return [];
    const expectedKey = makeThreadDirectKey(threadRootConversation.id);
    return conversations.filter((c) => c.directKey === expectedKey);
  }, [threadRootConversation, conversations]);

  const { messageCountsByConv, unreadCountsByConv } = useMemo(() => {
    const counts = new Map<string, number>();
    const unread = new Map<string, number>();
    const myId = currentUser?.id;
    for (const m of messages) {
      if (m.deleted || m.attachment?.snap?.isSnap) continue;
      counts.set(m.conversationId, (counts.get(m.conversationId) || 0) + 1);
      if (myId && m.senderId !== myId && !m.readBy.includes(myId)) {
        unread.set(m.conversationId, (unread.get(m.conversationId) || 0) + 1);
      }
    }
    return { messageCountsByConv: counts, unreadCountsByConv: unread };
  }, [messages, currentUser?.id]);

  const followedThreadSet = useMemo(() => new Set(followedThreadIds), [followedThreadIds]);
  const activeFollowingCount = useMemo(() => {
    const existingIds = new Set(conversations.map((c) => c.id));
    return followedThreadIds.filter((id) => existingIds.has(id)).length;
  }, [conversations, followedThreadIds]);

  const handleToggleFollowThread = useCallback(
    (targetId: string) => {
      const userId = currentUserRef.current?.id;
      if (!userId) return;
      const target = conversations.find((c) => c.id === targetId);
      const label = target
        ? isRssConversation(target)
          ? 'RSS feed'
          : getThreadParentId(target)
          ? 'thread'
          : target.type === 'group'
          ? 'group'
          : 'chat'
        : 'thread';
      const localKey = `relay_followed_threads_${mode}_${userId}`;
      const isCurrentlyFollowed = followedThreadIdsRef.current.includes(targetId);
      const next = isCurrentlyFollowed
        ? followedThreadIdsRef.current.filter((id) => id !== targetId)
        : Array.from(new Set([...followedThreadIdsRef.current, targetId]));

      followedThreadIdsRef.current = next;
      setFollowedThreadIds(next);
      try {
        localStorage.setItem(localKey, JSON.stringify(next));
      } catch {
        // Ignore
      }
      showToast(isCurrentlyFollowed ? `Unfollowed ${label}.` : `Following ${label}.`);

      adapterRef.current
        ?.setThreadFollowed?.(targetId, !isCurrentlyFollowed)
        .then((synced) => {
          if (currentUserRef.current?.id !== userId) return;
          followedThreadIdsRef.current = synced;
          setFollowedThreadIds(synced);
          try {
            localStorage.setItem(localKey, JSON.stringify(synced));
          } catch {
            // Ignore
          }
        })
        .catch(() => {});
    },
    [conversations, mode, showToast]
  );

  const activeMessages = useMemo(
    () =>
      activeConversationId
        ? messages
            .filter((m) => m.conversationId === activeConversationId && !m.attachment?.snap?.isSnap)
            .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        : [],
    [messages, activeConversationId]
  );

  const activeScheduledMessages = useMemo(
    () =>
      activeConversationId
        ? scheduledMessages
            .filter((s) => s.conversationId === activeConversationId)
            .sort((a, b) => a.sendAt.localeCompare(b.sendAt))
        : [],
    [scheduledMessages, activeConversationId]
  );

  useEffect(() => {
    if (!currentUser) {
      setCalendarEvents([]);
      setThreadSortModes({});
      setThreadOrders({});
      return;
    }
    setCalendarEvents(loadCalendarEvents(mode, currentUser.id));
    setThreadSortModes(loadThreadSortModes(mode, currentUser.id));
    setThreadOrders(loadThreadOrders(mode, currentUser.id));
  }, [mode, currentUser?.id]);

  const handleChangeThreadSortMode = useCallback(
    (parentConversationId: string, nextMode: ChatSortMode) => {
      if (!currentUser) return;
      setThreadSortModes((prev) => {
        const updated = { ...prev, [parentConversationId]: nextMode };
        saveThreadSortModes(mode, currentUser.id, updated);
        return updated;
      });
    },
    [mode, currentUser]
  );

  const handleChangeThreadOrder = useCallback(
    (parentConversationId: string, nextIds: string[]) => {
      if (!currentUser) return;
      setThreadOrders((prev) => {
        const updated = { ...prev, [parentConversationId]: nextIds };
        saveThreadOrders(mode, currentUser.id, updated);
        return updated;
      });
    },
    [mode, currentUser]
  );

  const handleResetThreadOrder = useCallback(
    (parentConversationId: string) => {
      if (!currentUser) return;
      setThreadOrders((prev) => {
        const updated = { ...prev };
        delete updated[parentConversationId];
        saveThreadOrders(mode, currentUser.id, updated);
        return updated;
      });
    },
    [mode, currentUser]
  );

  const openTaskCount = useMemo(() => {
    let count = 0;
    for (const m of messages) {
      if (m.deleted) continue;
      if (m.attachment?.database?.isDatabase) {
        count += m.attachment.database.rows.filter((r) => !r.done).length;
      } else if (m.type === 'text' && m.text) {
        count += parseChecklistTasksFromMessage(m).filter((t) => !t.done).length;
      }
    }
    return count;
  }, [messages]);

  // Load workspace-scoped wiki metadata whenever currentUser changes
  useEffect(() => {
    setWikiStore(loadWikiStore(currentUser?.id));
  }, [currentUser?.id]);

  const updateWikiStore = useCallback(
    (updater: (prev: WikiStoreState) => WikiStoreState) => {
      setWikiStore((prev) => {
        const next = updater(prev);
        saveWikiStore(currentUser?.id, next);
        return next;
      });
    },
    [currentUser?.id]
  );

  const wikiIndex = useMemo(
    () => buildWikiIndex(messages, conversations, wikiStore),
    [messages, conversations, wikiStore]
  );

  const sidePeekMessage = useMemo(
    () => (sidePeekMessageId ? messages.find((m) => m.id === sidePeekMessageId) || null : null),
    [messages, sidePeekMessageId]
  );

  const activeSidePeekWikiPage = useMemo(() => {
    if (sidePeekWikiPageId) return wikiIndex.pagesById.get(sidePeekWikiPageId) || null;
    if (sidePeekMessageId) return wikiIndex.pagesById.get(msgPageId(sidePeekMessageId)) || null;
    return null;
  }, [sidePeekWikiPageId, sidePeekMessageId, wikiIndex.pagesById]);

  const sidePeekMembers = useMemo(() => {
    const targetMsg = sidePeekMessage || activeSidePeekWikiPage?.rawMessage || null;
    if (!targetMsg) return [];
    const conv = conversations.find((c) => c.id === targetMsg.conversationId);
    if (!conv) return currentUser ? [currentUser] : [];
    const list: ChatUser[] = [];
    const seen = new Set<string>();
    for (const pid of conv.participantIds) {
      if (seen.has(pid)) continue;
      seen.add(pid);
      const user = profilesMap.get(pid) || (currentUser && currentUser.id === pid ? currentUser : undefined);
      if (user) list.push(user);
    }
    return list;
  }, [sidePeekMessage, activeSidePeekWikiPage, conversations, profilesMap, currentUser]);

  const handleCreateWikiPage = useCallback(
    (title: string, parentId: string | null): WikiPageRecord => {
      const rawId =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID().slice(0, 12)
          : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const now = new Date().toISOString();
      const authorId = currentUser?.id || 'local';
      const authorName = currentUser?.name || 'You';
      const customPage: CustomWikiPage = {
        id: rawId,
        title: title.trim() || 'Untitled page',
        content: `# ${title.trim() || 'Untitled page'}\n\n`,
        parentId,
        conversationId: activeConversationId || undefined,
        authorId,
        authorName,
        createdAt: now,
        updatedAt: now,
      };
      updateWikiStore((prev) => ({
        ...prev,
        customPages: [customPage, ...prev.customPages],
      }));
      const convTitle = activeConversationId
        ? conversations.find((c) => c.id === activeConversationId)?.title
        : undefined;
      return {
        id: wikiPageId(rawId),
        source: 'wiki',
        title: customPage.title,
        content: customPage.content,
        excerpt: buildPageExcerpt(customPage.content),
        parentId,
        conversationId: customPage.conversationId,
        conversationTitle: convTitle,
        authorId,
        authorName,
        createdAt: now,
        updatedAt: now,
        outgoingLinks: parseWikiLinks(customPage.content),
        backlinks: [],
        childrenIds: [],
      };
    },
    [currentUser?.id, currentUser?.name, activeConversationId, conversations, updateWikiStore]
  );

  const handleOpenWikiPage = useCallback((page: WikiPageRecord) => {
    if (page.source === 'message' && page.messageId) {
      setSidePeekWikiPageId(null);
      setSidePeekMessageId(page.messageId);
    } else {
      setSidePeekMessageId(null);
      setSidePeekWikiPageId(page.id);
    }
  }, []);

  const handleOpenWikiLink = useCallback(
    (target: { title: string; id?: string }) => {
      const existing = resolveWikiLink(wikiIndex, target);
      if (existing) {
        handleOpenWikiPage(existing);
        return;
      }
      const created = handleCreateWikiPage(target.title, null);
      setSidePeekMessageId(null);
      setSidePeekWikiPageId(created.id);
      showToast(`Created page "${created.title}".`);
    },
    [wikiIndex, handleOpenWikiPage, handleCreateWikiPage, showToast]
  );

  const handleOpenMessageAsPage = useCallback(
    (msg: ChatMessage) => {
      const canonicalId = msgPageId(msg.id);
      if (!wikiIndex.pagesById.has(canonicalId)) {
        updateWikiStore((prev) =>
          prev.promotedMessageIds.includes(msg.id)
            ? prev
            : { ...prev, promotedMessageIds: [...prev.promotedMessageIds, msg.id] }
        );
      }
      setSidePeekWikiPageId(null);
      setSidePeekMessageId(msg.id);
    },
    [wikiIndex.pagesById, updateWikiStore]
  );

  const handleMoveWikiPage = useCallback(
    (pageId: string, newParentId: string | null) => {
      if (wouldCreateCycle(pageId, newParentId, wikiIndex.pagesById)) {
        showToast('Cannot move a page inside itself or one of its sub-pages.');
        return;
      }
      updateWikiStore((prev) => ({
        ...prev,
        parentByPageId: { ...prev.parentByPageId, [pageId]: newParentId },
        customPages: pageId.startsWith('wiki:')
          ? prev.customPages.map((cp) =>
              wikiPageId(cp.id) === pageId ? { ...cp, parentId: newParentId } : cp
            )
          : prev.customPages,
      }));
    },
    [wikiIndex.pagesById, updateWikiStore, showToast]
  );

  const handleSaveWikiPage = useCallback(
    async (page: WikiPageRecord, nextTitle: string, nextContent: string) => {
      const rawId = stripWikiPrefix(page.id);
      const now = new Date().toISOString();
      updateWikiStore((prev) => ({
        ...prev,
        customPages: prev.customPages.map((cp) =>
          cp.id === rawId
            ? { ...cp, title: nextTitle.trim() || cp.title, content: nextContent, updatedAt: now }
            : cp
        ),
      }));
    },
    [updateWikiStore]
  );

  const handleDeleteWikiPage = useCallback(
    (pageId: string) => {
      const rawId = stripWikiPrefix(pageId);
      updateWikiStore((prev) => {
        const nextParents: Record<string, string | null> = {};
        for (const [k, v] of Object.entries(prev.parentByPageId)) {
          if (k === pageId) continue;
          nextParents[k] = v === pageId ? null : v;
        }
        return {
          ...prev,
          customPages: prev.customPages
            .filter((cp) => cp.id !== rawId)
            .map((cp) => (cp.parentId === pageId ? { ...cp, parentId: null } : cp)),
          parentByPageId: nextParents,
        };
      });
      if (sidePeekWikiPageId === pageId) {
        setSidePeekWikiPageId(null);
      }
    },
    [updateWikiStore, sidePeekWikiPageId]
  );

  const activeHeaderSnapStatus = useMemo<'unopened' | 'replay' | 'sent' | null>(() => {
    if (!activeConversationId || !currentUser) return null;
    let status: 'unopened' | 'replay' | 'sent' | null = null;
    for (const m of messages) {
      if (m.conversationId !== activeConversationId || m.deleted) continue;
      const snap = m.attachment?.snap;
      if (!snap?.isSnap || !m.attachment?.url) continue;
      if (m.senderId === currentUser.id) {
        if (!status) status = 'sent';
        continue;
      }
      const views = snap.views[currentUser.id] || 0;
      const replayed = Boolean(snap.replayedBy?.includes(currentUser.id));
      if (views === 0) return 'unopened';
      if (views === 1 && !replayed) status = 'replay';
    }
    return status;
  }, [messages, activeConversationId, currentUser]);

  const starredMessages = useMemo(() => {
    if (!currentUser) return [];
    return messages
      .filter((m) => !m.attachment?.snap?.isSnap && m.starredBy.includes(currentUser.id))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [messages, currentUser]);

  const totalUnreadCount = useMemo(() => {
    if (!currentUser) return 0;
    return messages.filter(
      (m) =>
        m.senderId !== currentUser.id &&
        !m.deleted &&
        !m.attachment?.snap?.isSnap &&
        !m.readBy.includes(currentUser.id)
    ).length;
  }, [messages, currentUser]);

  const unmutedUnreadCount = useMemo(() => {
    if (!currentUser) return 0;
    const mutedIds = new Set(
      conversations
        .filter((c) => c.mutedBy.includes(currentUser.id))
        .map((c) => c.id)
    );
    return messages.filter(
      (m) =>
        m.senderId !== currentUser.id &&
        !m.deleted &&
        !m.attachment?.snap?.isSnap &&
        !m.readBy.includes(currentUser.id) &&
        !mutedIds.has(m.conversationId)
    ).length;
  }, [messages, conversations, currentUser]);

  useEffect(() => {
    updateDocumentTitleUnread(notificationPrefs.enabled ? unmutedUnreadCount : 0);
  }, [notificationPrefs.enabled, unmutedUnreadCount]);

  const contactsCount = useMemo(
    () => (currentUser ? profiles.filter((p) => p.id !== currentUser.id).length : 0),
    [profiles, currentUser]
  );

  const activePostModal = useMemo(
    () => (activePostModalId ? profilePosts.find((p) => p.id === activePostModalId) || null : null),
    [profilePosts, activePostModalId]
  );

  const activePeerPosts = useMemo(() => {
    if (!activeConversation || !currentUser || isRssConversation(activeConversation)) return [];
    if (activeConversation.type === 'group') {
      const memberSet = new Set(activeConversation.participantIds);
      return profilePosts
        .filter((p) => memberSet.has(p.authorId))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    const display = getConversationDisplay(activeConversation, currentUser.id, profilesMap);
    if (!display.peer) return [];
    return profilePosts
      .filter((p) => p.authorId === display.peer!.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [activeConversation, currentUser, profilesMap, profilePosts]);

  const statusGroups = useMemo<StatusAuthorGroup[]>(() => {
    if (!currentUser) return [];
    const now = Date.now();
    const byAuthor = new Map<string, UserStatus[]>();
    for (const s of statuses) {
      if (new Date(s.expiresAt).getTime() <= now) continue;
      const list = byAuthor.get(s.authorId) || [];
      list.push(s);
      byAuthor.set(s.authorId, list);
    }
    const groups: StatusAuthorGroup[] = [];
    for (const [authorId, list] of byAuthor.entries()) {
      const sorted = [...list].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      const user = profilesMap.get(authorId) || (authorId === currentUser.id ? currentUser : undefined);
      groups.push({
        authorId,
        authorName: user?.name || sorted[0].authorName || 'Member',
        avatarUrl: user?.avatarUrl || '',
        statuses: sorted,
      });
    }
    return groups.sort((a, b) => {
      if (a.authorId === currentUser.id) return -1;
      if (b.authorId === currentUser.id) return 1;
      const aUnseen = a.statuses.some((s) => !s.viewedBy.includes(currentUser.id));
      const bUnseen = b.statuses.some((s) => !s.viewedBy.includes(currentUser.id));
      if (aUnseen !== bUnseen) return aUnseen ? -1 : 1;
      const aLatest = a.statuses[a.statuses.length - 1]?.createdAt || '';
      const bLatest = b.statuses[b.statuses.length - 1]?.createdAt || '';
      return bLatest.localeCompare(aLatest);
    });
  }, [statuses, profilesMap, currentUser]);

  const handleRequestPhoneOtp = async (phone: string) => {
    if (!adapterRef.current) throw new Error('Backend not ready.');
    return adapterRef.current.requestPhoneOtp(phone);
  };

  const handleVerifyPhoneOtp = async (tokenId: string, secret: string, name?: string) => {
    if (!adapterRef.current) return;
    const res = await adapterRef.current.verifyPhoneOtp(tokenId, secret, name);
    applyBootstrap(res);
  };

  const handleSignInWithPhone = async (phone: string, name?: string) => {
    if (!adapterRef.current) return;
    const res = await adapterRef.current.signInWithPhone(phone, name);
    applyBootstrap(res);
  };

  const handleSignIn = async (email: string, password: string) => {
    if (!adapterRef.current) return;
    const res = await adapterRef.current.signIn(email, password);
    applyBootstrap(res);
  };

  const handleSignUp = async (name: string, email: string, password: string) => {
    if (!adapterRef.current) return;
    const res = await adapterRef.current.signUp(name, email, password);
    applyBootstrap(res);
  };

  const handleSignOut = async () => {
    await adapterRef.current?.signOut();
    setCurrentUser(null);
    setConversations([]);
    setMessages([]);
    setProfiles([]);
    setActiveConversationId(null);
    setInfoOpen(false);
    setThreadsOpen(false);
    setFollowedThreadIds([]);
    setThreadSortModes({});
    setThreadOrders({});
    setProfilePosts([]);
    setActivePostModalId(null);
    setStatuses([]);
    setScheduledMessages([]);
    setCalendarEvents([]);
    setCalendarEventModal({ open: false, editingEvent: null });
    setWorkspaceHubOpen(false);
    setThreadsSubTabOverride(null);
    setPollModalOpen(false);
    setDatabaseModalOpen(false);
    setSidePeekMessageId(null);
    setScheduleModalOpen(false);
    setGlobalSearchOpen(false);
    setForwardingMessage(null);
    setStatusViewerAuthorId(null);
    setStatusComposerOpen(false);
    setAlertItems([]);
    hasBootedRef.current = false;
    hydratedFromCacheRef.current = false;
    outboxRef.current = [];
    seenMessageIdsRef.current.clear();
    clearOfflineSnapshot(offlineScopeRef.current).catch(() => {});
  };

  const handleUpdateProfile = async (name: string, about: string) => {
    if (!adapterRef.current) return;
    const updated = await adapterRef.current.updateProfile(name, about);
    setCurrentUser(updated);
    setProfiles((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    setSavedProfiles(rememberProfile(updated, mode));
  };

  const handleCreatePost = async (caption: string, file?: File) => {
    if (!adapterRef.current?.createProfilePost) {
      throw new Error('Posting is not available right now.');
    }
    const created = await adapterRef.current.createProfilePost(caption, file);
    setProfilePosts((prev) => {
      const exists = prev.some((p) => p.id === created.id);
      const next = exists ? prev.map((p) => (p.id === created.id ? created : p)) : [created, ...prev];
      return next.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    });
    showToast('Post shared to your profile.');
  };

  const handleCreateStatus = async (input: { caption: string; file?: File; bgColor?: StatusBgKey }) => {
    if (!adapterRef.current?.createStatus) {
      throw new Error('Statuses are not available right now.');
    }
    const created = await adapterRef.current.createStatus(input);
    setStatuses((prev) => {
      const exists = prev.some((s) => s.id === created.id);
      const next = exists ? prev.map((s) => (s.id === created.id ? created : s)) : [...prev, created];
      return next.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    });
    showToast('Status shared for 24 hours.');
  };

  const handleMarkStatusViewed = useCallback((statusId: string) => {
    const myId = currentUserRef.current?.id;
    if (!myId || !adapterRef.current?.markStatusViewed) return;
    setStatuses((prev) =>
      prev.map((s) =>
        s.id === statusId && !s.viewedBy.includes(myId)
          ? { ...s, viewedBy: [...s.viewedBy, myId] }
          : s
      )
    );
    adapterRef.current
      .markStatusViewed(statusId)
      .then((updated) => {
        if (updated) {
          setStatuses((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
        }
      })
      .catch(() => {});
  }, []);

  const handleToggleLikeStatus = useCallback((statusId: string) => {
    const myId = currentUserRef.current?.id;
    if (!myId || !adapterRef.current?.toggleLikeStatus) return;
    setStatuses((prev) =>
      prev.map((s) => {
        if (s.id !== statusId) return s;
        const liked = s.likes.includes(myId);
        return {
          ...s,
          likes: liked ? s.likes.filter((id) => id !== myId) : [...s.likes, myId],
        };
      })
    );
    adapterRef.current
      .toggleLikeStatus(statusId)
      .then((updated) => {
        if (updated) {
          setStatuses((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
        }
      })
      .catch(() => {});
  }, []);

  const handleDeleteStatus = useCallback(
    async (statusId: string) => {
      if (!adapterRef.current?.deleteStatus) return;
      await adapterRef.current.deleteStatus(statusId);
      setStatuses((prev) => prev.filter((s) => s.id !== statusId));
      showToast('Status deleted.');
    },
    [showToast]
  );

  const handleReplyToStatus = useCallback(
    async (authorId: string, status: UserStatus, text: string) => {
      const adapter = adapterRef.current;
      const myUser = currentUserRef.current;
      if (!adapter || !myUser) return;
      const conv = await adapter.ensureDirectConversation(authorId);
      setConversations((prev) => (prev.some((c) => c.id === conv.id) ? prev : [conv, ...prev]));
      const clientId = generateClientId();
      const author = profilesMap.get(authorId);
      const snippet = status.caption?.trim()
        ? status.caption.trim().slice(0, 72)
        : status.media?.mimeType?.startsWith('video/')
          ? 'Video status'
          : 'Photo status';
      const confirmed = await adapter.sendMessage({
        id: clientId,
        conversationId: conv.id,
        text,
        type: 'text',
        replyPreview: `Status · ${snippet}`,
        replySenderName: author?.name || status.authorName,
        deleteAfterViewing: false,
      });
      setMessages((prev) =>
        prev.some((m) => m.id === confirmed.id) ? prev : [...prev, { ...confirmed, pending: false }]
      );
      showToast(`Reply sent to ${(author?.name || status.authorName).split(' ')[0]}.`);
    },
    [profilesMap, showToast]
  );

  const handleToggleLikePost = useCallback(
    (postId: string) => {
      const myId = currentUserRef.current?.id;
      if (!myId || !adapterRef.current?.toggleLikeProfilePost) return;
      const previous = profilePosts.find((p) => p.id === postId);
      setProfilePosts((prev) =>
        prev.map((p) => {
          if (p.id !== postId) return p;
          const liked = p.likes.includes(myId);
          return {
            ...p,
            likes: liked ? p.likes.filter((id) => id !== myId) : [...p.likes, myId],
          };
        })
      );
      adapterRef.current
        .toggleLikeProfilePost(postId)
        .then((updated) => {
          if (updated) {
            setProfilePosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
          }
        })
        .catch(() => {
          if (previous) {
            setProfilePosts((prev) => prev.map((p) => (p.id === previous.id ? previous : p)));
          }
          showToast('Could not update like.');
        });
    },
    [profilePosts, showToast]
  );

  const handleDeletePost = async (postId: string) => {
    if (!adapterRef.current?.deleteProfilePost) return;
    await adapterRef.current.deleteProfilePost(postId);
    setProfilePosts((prev) => prev.filter((p) => p.id !== postId));
    setActivePostModalId((cur) => (cur === postId ? null : cur));
    showToast('Post deleted.');
  };

  const handleSwitchProfile = async (profile: SavedProfileEntry) => {
    if (!adapterRef.current) return;
    if (profile.mode === 'local' && mode === 'local') {
      setSwitchingProfileId(profile.id);
      try {
        const res = profile.phone
          ? await adapterRef.current.signInWithPhone(profile.phone, profile.name)
          : await adapterRef.current.signUp(profile.name, profile.email, '');
        setActiveConversationId(null);
        setInfoOpen(false);
        setThreadsOpen(false);
        applyBootstrap(res);
        showToast(`Switched to ${res.user.name}.`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not switch profile.');
      } finally {
        setSwitchingProfileId(null);
      }
      return;
    }

    // Appwrite Cloud mode: sign out cleanly and pre-fill credentials for secure re-auth
    setAuthPrefill({
      email: profile.email || undefined,
      phone: profile.phone || undefined,
      name: profile.name,
    });
    await handleSignOut();
    showToast(`Sign in to continue as ${profile.name}.`);
  };

  const handleAddAccount = async () => {
    setAuthPrefill(null);
    await handleSignOut();
  };

  const handleRemoveSavedProfile = (profileId: string) => {
    setSavedProfiles(removeSavedProfile(profileId, mode));
  };

  const handleStartDirect = async (targetUserId: string) => {
    if (!adapterRef.current) return;
    const conv = await adapterRef.current.ensureDirectConversation(targetUserId);
    setConversations((prev) => (prev.some((c) => c.id === conv.id) ? prev : [conv, ...prev]));
    setActiveConversationId(conv.id);
    setActiveTab('chat');
  };

  const handleCreateGroup = async (title: string, description: string, participantIds: string[]) => {
    if (!adapterRef.current) return;
    const conv = await adapterRef.current.createGroupConversation(title, description, participantIds);
    setConversations((prev) => (prev.some((c) => c.id === conv.id) ? prev : [conv, ...prev]));
    setActiveConversationId(conv.id);
    setActiveTab('chat');
  };

  const handleSyncRssFeed = useCallback(
    async (
      conv: ChatConversation,
      opts?: { silent?: boolean; maxNew?: number; prefetchedItems?: FetchedRssItem[] }
    ) => {
      const adapter = adapterRef.current;
      const feedUrl = getRssFeedUrl(conv);
      if (!adapter || !feedUrl || syncingRssRef.current.has(conv.id)) return;

      syncingRssRef.current.add(conv.id);
      setSyncingRssIds((prev) => (prev.includes(conv.id) ? prev : [...prev, conv.id]));
      lastRssSyncRef.current.set(conv.id, Date.now());

      try {
        const items = opts?.prefetchedItems ?? (await fetchRssFeed(feedUrl)).items;
        const existingKeys = new Set<string>();
        for (const m of messagesRef.current) {
          if (m.conversationId !== conv.id) continue;
          const rss = m.attachment?.rss;
          if (!rss?.isRss) continue;
          if (rss.guid) existingKeys.add(rss.guid);
          if (rss.link) existingKeys.add(rss.link);
        }

        const maxNew = opts?.maxNew ?? 8;
        const unseen = items
          .filter((item) => {
            const key = item.guid || item.link;
            if (!key) return false;
            return !existingKeys.has(item.guid) && !existingKeys.has(item.link);
          })
          .slice(0, maxNew)
          .reverse();

        if (unseen.length === 0) {
          if (!opts?.silent) showToast('RSS feed is already up to date.');
          return;
        }

        let posted = 0;
        for (const item of unseen) {
          try {
            const confirmed = await adapter.sendMessage({
              id: generateClientId(),
              conversationId: conv.id,
              text: item.title,
              type: 'text',
              deleteAfterViewing: false,
              attachment: {
                id: (item.guid || item.link || generateClientId()).slice(0, 80),
                name: item.title,
                mimeType: 'application/rss+xml',
                size: 0,
                url: item.link,
                rss: {
                  isRss: true,
                  guid: item.guid,
                  title: item.title,
                  link: item.link,
                  summary: item.summary,
                  sourceName: conv.title || 'RSS Feed',
                  imageUrl: item.imageUrl,
                  pubDate: item.pubDate,
                },
              },
            });
            setMessages((prev) =>
              prev.some((m) => m.id === confirmed.id) ? prev : [...prev, { ...confirmed, pending: false }]
            );
            posted += 1;
          } catch {
            // Continue posting remaining feed items
          }
        }

        if (!opts?.silent && posted > 0) {
          showToast(`Posted ${posted} new ${posted === 1 ? 'article' : 'articles'}.`);
        }
      } catch (err) {
        if (!opts?.silent) {
          showToast(err instanceof Error ? err.message : 'Could not fetch RSS feed.');
        }
      } finally {
        syncingRssRef.current.delete(conv.id);
        setSyncingRssIds((prev) => prev.filter((id) => id !== conv.id));
      }
    },
    [showToast]
  );

  const handleCreateRss = async (
    title: string,
    feedUrl: string,
    participantIds: string[],
    prefetchedItems?: FetchedRssItem[]
  ) => {
    if (!adapterRef.current) return;
    const conv = adapterRef.current.createRssConversation
      ? await adapterRef.current.createRssConversation(title, feedUrl, participantIds)
      : await adapterRef.current.createGroupConversation(title, feedUrl, participantIds);
    setConversations((prev) => (prev.some((c) => c.id === conv.id) ? prev : [conv, ...prev]));
    setActiveConversationId(conv.id);
    setActiveTab('chat');
    showToast(`RSS bot "${conv.title}" created.`);
    handleSyncRssFeed(conv, { maxNew: 5, prefetchedItems }).catch(() => {});
  };

  const handleRefreshMcpTools = useCallback(
    async (conv: ChatConversation) => {
      const cfg = getBotConfig(conv);
      if (!cfg || cfg.provider !== 'mcp' || !cfg.endpoint) return;
      try {
        const apiKey = loadBotKey(conv.id) || undefined;
        const res = await fetchMcpTools({ endpoint: cfg.endpoint, apiKey });
        saveCachedMcpTools(conv.id, res.tools);
        setMcpToolsByConv((prev) => ({ ...prev, [conv.id]: res.tools }));
        showToast(`Loaded ${res.tools.length} MCP ${res.tools.length === 1 ? 'tool' : 'tools'}.`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not refresh MCP tools.');
      }
    },
    [showToast]
  );

  const handleCreateBot = async (input: CreateBotInput) => {
    const adapter = adapterRef.current;
    if (!adapter) return;
    const configJson = serializeBotConfig(input.config);
    const conv = adapter.createBotConversation
      ? await adapter.createBotConversation(input.config.botName, configJson, input.participantIds)
      : await adapter.createGroupConversation(input.config.botName, configJson, input.participantIds);

    if (input.apiKey) {
      saveBotKey(conv.id, input.apiKey, input.rememberOnDevice);
    }
    if (input.mcpRouterApiKey) {
      saveBotRouterKey(conv.id, input.mcpRouterApiKey, input.rememberOnDevice);
    }
    if (input.mcpTools && input.mcpTools.length > 0) {
      saveCachedMcpTools(conv.id, input.mcpTools);
      setMcpToolsByConv((prev) => ({ ...prev, [conv.id]: input.mcpTools! }));
    }
    setBotKeyVersion((v) => v + 1);
    setConversations((prev) => (prev.some((c) => c.id === conv.id) ? prev : [conv, ...prev]));
    setActiveConversationId(conv.id);
    setInfoOpen(false);
    setActiveTab('chat');
    showToast(`AI Bot "${conv.title}" created.`);

    // Post a concise welcome message from the bot
    const welcomeText =
      input.config.provider === 'mcp'
        ? input.mcpTools && input.mcpTools.length > 0
          ? `Connected with ${input.mcpTools.length} MCP ${
              input.mcpTools.length === 1 ? 'tool' : 'tools'
            }. Tap a tool below the composer or send a message to get started.`
          : 'MCP Server connected. Send /tools to discover available tools.'
        : `Hi! I'm ${input.config.botName} (${input.config.model || 'default'}). Send a message to start chatting.`;
    try {
      const welcome = await adapter.sendMessage({
        id: generateClientId(),
        conversationId: conv.id,
        text: welcomeText,
        type: 'text',
        deleteAfterViewing: false,
        attachment: {
          id: generateClientId(),
          name: input.config.botName,
          mimeType: 'application/json',
          size: 0,
          url: '',
          bot: {
            isBot: true,
            provider: input.config.provider,
            botName: input.config.botName,
            model: input.config.model,
          },
        },
      });
      setMessages((prev) =>
        prev.some((m) => m.id === welcome.id) ? prev : [...prev, { ...welcome, pending: false }]
      );
    } catch {
      // Non-fatal welcome message
    }
  };

  const handleTriggerBotReply = useCallback(
    async (conv: ChatConversation, userPrompt: string) => {
      const adapter = adapterRef.current;
      const cfg = getBotConfig(conv);
      if (!adapter || !cfg) return;

      const apiKey = loadBotKey(conv.id);
      const routerKey = loadBotRouterKey(conv.id);

      setBotThinkingIds((prev) => (prev.includes(conv.id) ? prev : [...prev, conv.id]));
      try {
        let toolCall: { name: string; arguments: Record<string, unknown> } | undefined;
        if (cfg.provider === 'mcp') {
          const callMatch = userPrompt.match(/^\/call\s+([^\s]+)(?:\s+([\s\S]+))?$/i);
          if (callMatch) {
            let parsedArgs: Record<string, unknown> = {};
            if (callMatch[2]?.trim()) {
              try {
                const parsed = JSON.parse(callMatch[2].trim());
                if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                  parsedArgs = parsed as Record<string, unknown>;
                }
              } catch {
                throw new Error('Invalid JSON arguments for /call. Example: /call search {"query":"hello"}');
              }
            }
            toolCall = { name: callMatch[1], arguments: parsedArgs };
          }
        }

        const history = messagesRef.current
          .filter((m) => m.conversationId === conv.id && !m.deleted && m.text.trim())
          .slice(-14)
          .map((m) => ({
            role: (m.attachment?.bot?.isBot ? 'assistant' : 'user') as 'user' | 'assistant',
            content: m.text,
          }));
        if (!history.some((h) => h.role === 'user' && h.content === userPrompt)) {
          history.push({ role: 'user', content: userPrompt });
        }

        const res = await sendBotChat({
          provider: cfg.provider,
          apiKey: apiKey || undefined,
          model: cfg.model,
          endpoint: cfg.endpoint,
          systemPrompt: cfg.systemPrompt,
          messages: history,
          toolCall,
          mcpRouterProvider: cfg.mcpRouterProvider,
          mcpRouterApiKey: routerKey || undefined,
          mcpRouterModel: cfg.mcpRouterModel,
        });

        if (res.tools) {
          saveCachedMcpTools(conv.id, res.tools);
          setMcpToolsByConv((prev) => ({ ...prev, [conv.id]: res.tools! }));
        }

        const botReply = await adapter.sendMessage({
          id: generateClientId(),
          conversationId: conv.id,
          text: res.text,
          type: 'text',
          deleteAfterViewing: false,
          attachment: {
            id: generateClientId(),
            name: cfg.botName,
            mimeType: 'application/json',
            size: 0,
            url: '',
            bot: {
              isBot: true,
              provider: cfg.provider,
              botName: cfg.botName,
              model: res.model || cfg.model,
              toolName: res.toolName,
            },
          },
        });
        setMessages((prev) =>
          prev.some((m) => m.id === botReply.id) ? prev : [...prev, { ...botReply, pending: false }]
        );
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Could not reach the bot.';
        try {
          const errorReply = await adapter.sendMessage({
            id: generateClientId(),
            conversationId: conv.id,
            text: errMsg,
            type: 'text',
            deleteAfterViewing: false,
            attachment: {
              id: generateClientId(),
              name: cfg.botName,
              mimeType: 'application/json',
              size: 0,
              url: '',
              bot: {
                isBot: true,
                provider: cfg.provider,
                botName: cfg.botName,
                model: cfg.model,
                isError: true,
              },
            },
          });
          setMessages((prev) =>
            prev.some((m) => m.id === errorReply.id)
              ? prev
              : [...prev, { ...errorReply, pending: false }]
          );
        } catch {
          showToast(errMsg);
        }
      } finally {
        setBotThinkingIds((prev) => prev.filter((id) => id !== conv.id));
      }
    },
    [showToast]
  );

  // Auto-sync active RSS feed conversation when opened (cooldown: 3 minutes)
  useEffect(() => {
    if (activeTab !== 'chat' || !activeConversationId || !currentUser) return;
    const conv = conversations.find((c) => c.id === activeConversationId);
    if (!conv || !isRssConversation(conv)) return;
    const last = lastRssSyncRef.current.get(conv.id) || 0;
    if (Date.now() - last > 3 * 60 * 1000) {
      handleSyncRssFeed(conv, { silent: true, maxNew: 6 }).catch(() => {});
    }
  }, [activeTab, activeConversationId, conversations, currentUser, handleSyncRssFeed]);

  const handleCreateThread = async (parentConversationId: string, title: string, starterMessage?: string) => {
    if (!adapterRef.current || !currentUser) return;
    const thread = await adapterRef.current.createThreadConversation(parentConversationId, title, starterMessage);
    setConversations((prev) => (prev.some((c) => c.id === thread.id) ? prev : [thread, ...prev]));
    setActiveConversationId(thread.id);
    setActiveTab('chat');
    if (window.innerWidth < 768) setThreadsOpen(false);
    if (!followedThreadIdsRef.current.includes(thread.id)) {
      const next = [...followedThreadIdsRef.current, thread.id];
      followedThreadIdsRef.current = next;
      setFollowedThreadIds(next);
      try {
        localStorage.setItem(`relay_followed_threads_${mode}_${currentUser.id}`, JSON.stringify(next));
      } catch {
        // Ignore
      }
    }
    adapterRef.current.setThreadFollowed?.(thread.id, true).catch(() => {});

    const firstText = (starterMessage || '').trim();
    if (firstText) {
      const clientId = generateClientId();
      try {
        const confirmed = await adapterRef.current.sendMessage({
          id: clientId,
          conversationId: thread.id,
          text: firstText,
          type: 'text',
        });
        setMessages((prev) =>
          prev.some((m) => m.id === confirmed.id) ? prev : [...prev, { ...confirmed, pending: false }]
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Thread created, but opening message failed.');
      }
    }
    showToast(`Thread "${thread.title}" created.`);
  };

  const handleToggleDeleteAfterViewing = useCallback(() => {
    if (!activeConversationId) return;
    setKeepChatsMap((prev) => {
      const currentlyKeeping = Boolean(prev[activeConversationId]);
      const next = { ...prev, [activeConversationId]: !currentlyKeeping };
      try {
        localStorage.setItem('relay_keep_chats_v1', JSON.stringify(next));
      } catch {
        // Ignore
      }
      showToast(
        currentlyKeeping
          ? 'Delete after viewing turned ON for this chat.'
          : 'Keeping text messages in this chat.'
      );
      return next;
    });
  }, [activeConversationId, showToast]);

  const handleSetDeleteAfterViewing = useCallback(
    (shouldDelete: boolean) => {
      if (!activeConversationId) return;
      const nextKeep = !shouldDelete;
      if (Boolean(keepChatsMap[activeConversationId]) === nextKeep) return;
      setKeepChatsMap((prev) => {
        const next = { ...prev, [activeConversationId]: nextKeep };
        try {
          localStorage.setItem('relay_keep_chats_v1', JSON.stringify(next));
        } catch {
          // Ignore
        }
        return next;
      });
      showToast(
        shouldDelete
          ? 'Delete after viewing turned ON for this chat.'
          : 'Keeping text messages in this chat.'
      );
    },
    [activeConversationId, keepChatsMap, showToast]
  );

  const handleOpenSnapForConversation = useCallback(
    (conv: ChatConversation) => {
      const userId = currentUserRef.current?.id;
      if (!userId) return;
      const snapsFromOthers = messagesRef.current
        .filter(
          (m) =>
            m.conversationId === conv.id &&
            !m.deleted &&
            m.senderId !== userId &&
            m.attachment?.snap?.isSnap &&
            Boolean(m.attachment?.url)
        )
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

      const unopened = snapsFromOthers.find(
        (m) => (m.attachment?.snap?.views[userId] || 0) === 0
      );
      if (unopened) {
        setSnapModal({
          open: true,
          mode: 'view',
          conversationId: conv.id,
          snapMessageId: unopened.id,
          isReplay: false,
        });
        return;
      }
      const replayable = snapsFromOthers.find(
        (m) =>
          (m.attachment?.snap?.views[userId] || 0) === 1 &&
          !(m.attachment?.snap?.replayedBy || []).includes(userId)
      );
      if (replayable) {
        setSnapModal({
          open: true,
          mode: 'view',
          conversationId: conv.id,
          snapMessageId: replayable.id,
          isReplay: true,
        });
        return;
      }
      const latestSentSnap = messagesRef.current
        .filter(
          (m) =>
            m.conversationId === conv.id &&
            !m.deleted &&
            m.senderId === userId &&
            m.attachment?.snap?.isSnap &&
            Boolean(m.attachment?.url)
        )
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      if (latestSentSnap) {
        setSnapModal({
          open: true,
          mode: 'view',
          conversationId: conv.id,
          snapMessageId: latestSentSnap.id,
          isReplay: false,
        });
        return;
      }
      setSnapModal({
        open: true,
        mode: 'send',
        conversationId: conv.id,
        snapMessageId: null,
        isReplay: false,
      });
    },
    []
  );

  const handleOpenSnapMessage = useCallback((message: ChatMessage, isReplay: boolean) => {
    setSnapModal({
      open: true,
      mode: 'view',
      conversationId: message.conversationId,
      snapMessageId: message.id,
      isReplay,
    });
  }, []);

  const handleRecordSnapView = useCallback(async (messageId: string, action: 'view' | 'replay') => {
    const updated = await adapterRef.current?.recordSnapView?.(messageId, action);
    if (updated) {
      setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      return updated;
    }
    return null;
  }, []);

  const handleSendSnap = useCallback(
    async (file: File, mediaKind: 'image' | 'video', caption: string, targetConvIds?: string[]) => {
      const targets =
        targetConvIds && targetConvIds.length > 0
          ? targetConvIds
          : (() => {
              const single = snapModal.conversationId || activeConvRef.current;
              return single ? [single] : [];
            })();
      if (!adapterRef.current || !currentUserRef.current || targets.length === 0) {
        throw new Error('Select a conversation to send your Snap.');
      }
      const uploaded = await adapterRef.current.uploadAttachment(file);
      let sentCount = 0;
      for (const convId of targets) {
        const clientId = generateClientId();
        const confirmed = await adapterRef.current.sendMessage({
          id: clientId,
          conversationId: convId,
          text: caption,
          type: mediaKind === 'video' ? 'file' : 'image',
          attachment: {
            ...uploaded,
            snap: {
              isSnap: true,
              mediaKind,
              maxViews: 1,
              views: {},
              replayedBy: [],
            },
          },
          deleteAfterViewing: false,
        });
        setMessages((prev) =>
          prev.some((m) => m.id === confirmed.id) ? prev : [...prev, { ...confirmed, pending: false }]
        );
        sentCount += 1;
      }
      showToast(
        sentCount > 1
          ? `Snap sent to ${sentCount} chats — viewable on profile icons.`
          : 'Snap sent — viewable on profile icon.'
      );
    },
    [snapModal.conversationId, showToast]
  );

  const handleSendText = async (
    text: string,
    replyTo?: ChatMessage,
    deleteAfterViewingOverride?: boolean,
    isContentBlock?: boolean
  ) => {
    if (!adapterRef.current || !currentUser || !activeConversationId) return;
    const activeConvObj = conversations.find((c) => c.id === activeConversationId) || null;
    const isBotChat = Boolean(activeConvObj && isBotConversation(activeConvObj));
    const shouldDeleteAfterViewing = isBotChat
      ? false
      : deleteAfterViewingOverride !== undefined
      ? deleteAfterViewingOverride
      : !keepChatsMap[activeConversationId];
    const clientId = generateClientId();
    const contentAttachment = isContentBlock
      ? {
          id: generateClientId(),
          name: 'Content block',
          mimeType: 'text/markdown',
          size: text.length,
          url: '',
          notionBlock: { isContent: true as const, align: 'left' as const },
        }
      : undefined;
    const optimistic: ChatMessage = {
      id: clientId,
      conversationId: activeConversationId,
      senderId: currentUser.id,
      senderName: currentUser.name,
      text,
      type: 'text',
      attachment: contentAttachment,
      replyToId: replyTo?.id,
      replyPreview: replyTo
        ? replyTo.text || replyTo.attachment?.name || (replyTo.type === 'audio' ? 'Voice message' : 'Photo')
        : undefined,
      replySenderName: replyTo?.senderName,
      reactions: {},
      readBy: [currentUser.id],
      starredBy: [],
      edited: false,
      deleted: false,
      deleteAfterViewing: shouldDeleteAfterViewing,
      createdAt: new Date().toISOString(),
      pending: true,
    };

    const queueMessageOffline = () => {
      const queued: OfflineOutboxMessage = {
        clientId,
        conversationId: activeConversationId,
        text,
        type: 'text',
        attachment: contentAttachment,
        replyToId: optimistic.replyToId,
        replyPreview: optimistic.replyPreview,
        replySenderName: optimistic.replySenderName,
        deleteAfterViewing: shouldDeleteAfterViewing,
        createdAt: optimistic.createdAt,
      };
      if (!outboxRef.current.some((q) => q.clientId === clientId)) {
        outboxRef.current = [...outboxRef.current, queued];
      }
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConversationId
            ? {
                ...c,
                lastMessageText: text.slice(0, 140),
                lastMessageSenderId: currentUser.id,
                lastMessageAt: optimistic.createdAt,
                lastMessageStatus: 'sent',
              }
            : c
        )
      );
      persistOfflineSnapshotNow();
      showToast('Saved offline — will send when back online.');
    };

    setMessages((prev) => [...prev, optimistic]);
    if (
      (typeof navigator !== 'undefined' && navigator.onLine === false) ||
      (!connected && hydratedFromCacheRef.current)
    ) {
      queueMessageOffline();
      return;
    }
    try {
      const confirmed = await adapterRef.current.sendMessage({
        id: clientId,
        conversationId: activeConversationId,
        text,
        type: 'text',
        attachment: contentAttachment,
        replyToId: optimistic.replyToId,
        replyPreview: optimistic.replyPreview,
        replySenderName: optimistic.replySenderName,
        deleteAfterViewing: shouldDeleteAfterViewing,
      });
      outboxRef.current = outboxRef.current.filter((q) => q.clientId !== clientId);
      setMessages((prev) => prev.map((m) => (m.id === clientId ? { ...confirmed, pending: false } : m)));
      if (mode === 'appwrite' && activeConvObj && !isBotChat && !isRssConversation(activeConvObj)) {
        const recipients = activeConvObj.participantIds.filter(
          (pid) => pid !== currentUser.id && !activeConvObj.mutedBy.includes(pid)
        );
        if (recipients.length > 0) {
          const isGroup = activeConvObj.type === 'group';
          notifyRecipientsViaServerPush({
            senderId: currentUser.id,
            recipientIds: recipients,
            conversationId: activeConvObj.id,
            messageId: confirmed.id,
            title: isGroup ? `${activeConvObj.title || 'Group'} · ${currentUser.name}` : currentUser.name,
            body: text.slice(0, 180) || 'New message',
            icon: (isGroup ? activeConvObj.avatarUrl : currentUser.avatarUrl) || './pwa-192x192.png',
          });
        }
      }
      if (isBotChat && activeConvObj) {
        handleTriggerBotReply(activeConvObj, text).catch(() => {});
      }
    } catch (err) {
      if (isNetworkError(err)) {
        queueMessageOffline();
        return;
      }
      setMessages((prev) => prev.filter((m) => m.id !== clientId));
      showToast(err instanceof Error ? err.message : 'Failed to send message.');
    }
  };

  const handleUploadAndSend = async (
    file: File,
    kind: 'image' | 'file' | 'audio',
    duration?: number,
    replyTo?: ChatMessage
  ) => {
    if (!adapterRef.current || !currentUser || !activeConversationId) return;
    const attachment = await adapterRef.current.uploadAttachment(file, duration);
    const clientId = generateClientId();
    const confirmed = await adapterRef.current.sendMessage({
      id: clientId,
      conversationId: activeConversationId,
      text: '',
      type: kind,
      attachment,
      replyToId: replyTo?.id,
      replyPreview: replyTo
        ? replyTo.text || replyTo.attachment?.name || 'Attachment'
        : undefined,
      replySenderName: replyTo?.senderName,
    });
    setMessages((prev) =>
      prev.some((m) => m.id === confirmed.id) ? prev : [...prev, { ...confirmed, pending: false }]
    );
    if (mode === 'appwrite') {
      const conv = conversationsRef.current.find((c) => c.id === activeConversationId);
      if (conv && !isBotConversation(conv) && !isRssConversation(conv)) {
        const recipients = conv.participantIds.filter(
          (pid) => pid !== currentUser.id && !conv.mutedBy.includes(pid)
        );
        if (recipients.length > 0) {
          const isGroup = conv.type === 'group';
          const label =
            kind === 'image' ? 'Sent a photo' : kind === 'audio' ? 'Sent a voice message' : `File: ${file.name}`;
          notifyRecipientsViaServerPush({
            senderId: currentUser.id,
            recipientIds: recipients,
            conversationId: conv.id,
            messageId: confirmed.id,
            title: isGroup ? `${conv.title || 'Group'} · ${currentUser.name}` : currentUser.name,
            body: label,
            icon: (isGroup ? conv.avatarUrl : currentUser.avatarUrl) || './pwa-192x192.png',
          });
        }
      }
    }
  };

  const handlePinMessage = useCallback(
    async (message: ChatMessage) => {
      const adapter = adapterRef.current;
      if (!adapter?.togglePinMessage) {
        showToast('Pinning messages is not available right now.');
        return;
      }
      const nextPinned = !message.pinned;
      try {
        await adapter.togglePinMessage(message.id);
        showToast(nextPinned ? 'Message pinned.' : 'Message unpinned.');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not update pin.');
      }
    },
    [showToast]
  );

  const handleCreatePoll = useCallback(
    async (poll: PollMeta) => {
      if (!adapterRef.current || !currentUser || !activeConversationId) return;
      const clientId = generateClientId();
      const confirmed = await adapterRef.current.sendMessage({
        id: clientId,
        conversationId: activeConversationId,
        text: poll.question,
        type: 'text',
        deleteAfterViewing: false,
        attachment: {
          id: generateClientId(),
          name: poll.question,
          mimeType: 'application/json',
          size: 0,
          url: '',
          poll,
        },
      });
      setMessages((prev) =>
        prev.some((m) => m.id === confirmed.id) ? prev : [...prev, { ...confirmed, pending: false }]
      );
      showToast('Poll sent.');
    },
    [currentUser, activeConversationId, showToast]
  );

  const handleVotePoll = useCallback(
    async (messageId: string, optionId: string) => {
      const adapter = adapterRef.current;
      if (!adapter?.votePoll) {
        showToast('Voting on polls is not available right now.');
        return;
      }
      try {
        await adapter.votePoll(messageId, optionId);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not record vote.');
      }
    },
    [showToast]
  );

  const handleClosePoll = useCallback(
    async (messageId: string) => {
      const adapter = adapterRef.current;
      if (!adapter?.closePoll) {
        showToast('Closing polls is not available right now.');
        return;
      }
      try {
        await adapter.closePoll(messageId);
        showToast('Poll closed.');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not close poll.');
      }
    },
    [showToast]
  );

  const handleCreateDatabase = useCallback(
    async (database: DatabaseMeta) => {
      if (!adapterRef.current || !currentUser || !activeConversationId) return;
      const clientId = generateClientId();
      const confirmed = await adapterRef.current.sendMessage({
        id: clientId,
        conversationId: activeConversationId,
        text: database.title,
        type: 'text',
        deleteAfterViewing: false,
        attachment: {
          id: generateClientId(),
          name: database.title,
          mimeType: 'application/json',
          size: 0,
          url: '',
          database,
        },
      });
      setMessages((prev) =>
        prev.some((m) => m.id === confirmed.id) ? prev : [...prev, { ...confirmed, pending: false }]
      );
      showToast('Database added.');
    },
    [currentUser, activeConversationId, showToast]
  );

  const handleSaveCalendarEvent = useCallback(
    (event: CalendarEvent) => {
      if (!currentUser) return;
      setCalendarEvents((prev) => {
        const exists = prev.some((e) => e.id === event.id);
        const next = exists ? prev.map((e) => (e.id === event.id ? event : e)) : [...prev, event];
        next.sort((a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || ''));
        saveCalendarEvents(mode, currentUser.id, next);
        return next;
      });
      showToast('Calendar event saved.');
    },
    [currentUser, mode, showToast]
  );

  const handleDeleteCalendarEvent = useCallback(
    (eventId: string) => {
      if (!currentUser) return;
      setCalendarEvents((prev) => {
        const next = prev.filter((e) => e.id !== eventId);
        saveCalendarEvents(mode, currentUser.id, next);
        return next;
      });
      showToast('Calendar event deleted.');
    },
    [currentUser, mode, showToast]
  );

  const handleOpenCalendar = useCallback(() => {
    setThreadsSubTabOverride('calendar');
    setActiveTab('thread');
  }, []);

  const handleUpdateDatabase = useCallback(
    async (messageId: string, database: DatabaseMeta) => {
      const adapter = adapterRef.current;
      const prevMsg = messagesRef.current.find((m) => m.id === messageId);
      const prevDb = prevMsg?.attachment?.database;
      const mergedDb = prevDb ? mergeDatabaseChanges(prevDb, database) : database;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId && m.attachment
            ? { ...m, attachment: { ...m.attachment, database: mergedDb } }
            : m
        )
      );
      if (!adapter?.updateDatabase) return;
      try {
        await adapter.updateDatabase(messageId, mergedDb);
      } catch (err) {
        if (prevDb) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === messageId && m.attachment
                ? { ...m, attachment: { ...m.attachment, database: prevDb } }
                : m
            )
          );
        }
        showToast(err instanceof Error ? err.message : 'Could not update database.');
      }
    },
    [showToast]
  );

  const handleToggleDatabaseRowDone = useCallback(
    async (messageId: string, rowId: string, done: boolean) => {
      const msg = messagesRef.current.find((m) => m.id === messageId);
      const db = msg?.attachment?.database;
      if (!db) return;
      const now = new Date().toISOString();
      const myId = currentUserRef.current?.id;
      const nextDb: DatabaseMeta = {
        ...db,
        updatedAt: now,
        rows: db.rows.map((r) =>
          r.id === rowId ? { ...r, done, updatedAt: now, updatedBy: myId } : r
        ),
      };
      await handleUpdateDatabase(messageId, nextDb);
    },
    [handleUpdateDatabase]
  );

  const handleToggleChecklist = useCallback(
    async (messageId: string, nextText: string) => {
      const adapter = adapterRef.current;
      const prevText = messagesRef.current.find((m) => m.id === messageId)?.text;
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, text: nextText, edited: true } : m))
      );
      if (!adapter) return;
      try {
        await adapter.editMessage(messageId, nextText);
      } catch (err) {
        if (prevText !== undefined) {
          setMessages((prev) =>
            prev.map((m) => (m.id === messageId ? { ...m, text: prevText } : m))
          );
        }
        showToast(err instanceof Error ? err.message : 'Could not update checklist.');
      }
    },
    [showToast]
  );

  const handleToggleChecklistLine = useCallback(
    (messageId: string, lineIndex: number, done: boolean) => {
      const msg = messagesRef.current.find((m) => m.id === messageId);
      if (!msg) return;
      const nextText = toggleChecklistLine(msg.text, lineIndex, done);
      if (nextText !== msg.text) {
        handleToggleChecklist(messageId, nextText).catch(() => {});
      }
    },
    [handleToggleChecklist]
  );

  const handleSaveDocText = useCallback(
    async (messageId: string, nextText: string) => {
      const adapter = adapterRef.current;
      const prevText = messagesRef.current.find((m) => m.id === messageId)?.text;
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, text: nextText, edited: true } : m))
      );
      if (!adapter) return;
      try {
        await adapter.editMessage(messageId, nextText);
        showToast('Document saved.');
      } catch (err) {
        if (prevText !== undefined) {
          setMessages((prev) =>
            prev.map((m) => (m.id === messageId ? { ...m, text: prevText } : m))
          );
        }
        showToast(err instanceof Error ? err.message : 'Could not save document.');
        throw err;
      }
    },
    [showToast]
  );

  const handleScheduleMessage = useCallback(
    async (text: string, sendAtIso: string) => {
      const adapter = adapterRef.current;
      if (!adapter?.createScheduledMessage || !activeConversationId) {
        throw new Error('Scheduled messages are available in Gvone local server mode.');
      }
      const created = await adapter.createScheduledMessage({
        conversationId: activeConversationId,
        text,
        sendAt: sendAtIso,
      });
      setScheduledMessages((prev) => {
        const exists = prev.some((s) => s.id === created.id);
        const next = exists ? prev.map((s) => (s.id === created.id ? created : s)) : [...prev, created];
        return next.sort((a, b) => a.sendAt.localeCompare(b.sendAt));
      });
      showToast('Message scheduled.');
    },
    [activeConversationId, showToast]
  );

  const handleCancelScheduled = useCallback(
    async (scheduledId: string) => {
      const adapter = adapterRef.current;
      if (!adapter?.cancelScheduledMessage) return;
      try {
        await adapter.cancelScheduledMessage(scheduledId);
        setScheduledMessages((prev) => prev.filter((s) => s.id !== scheduledId));
        showToast('Scheduled message canceled.');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not cancel scheduled message.');
      }
    },
    [showToast]
  );

  const handleSendScheduledNow = useCallback(
    async (scheduledId: string) => {
      const adapter = adapterRef.current;
      if (!adapter?.sendScheduledNow) return;
      try {
        const sent = await adapter.sendScheduledNow(scheduledId);
        setScheduledMessages((prev) => prev.filter((s) => s.id !== scheduledId));
        if (sent) {
          setMessages((prev) =>
            prev.some((m) => m.id === sent.id) ? prev : [...prev, { ...sent, pending: false }]
          );
        }
        showToast('Scheduled message sent.');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not send scheduled message.');
      }
    },
    [showToast]
  );

  const handleForwardMessage = useCallback(
    async (sourceMsg: ChatMessage, targets: ForwardTarget[], note: string) => {
      const adapter = adapterRef.current;
      const myUser = currentUserRef.current;
      if (!adapter || !myUser) return;
      if (sourceMsg.deleted || sourceMsg.attachment?.snap?.isSnap) {
        throw new Error('This message cannot be forwarded.');
      }
      const trimmedTargets = targets.slice(0, 5);
      const sourcePoll = sourceMsg.attachment?.poll?.isPoll ? sourceMsg.attachment.poll : null;
      const clonedAttachment = sourceMsg.attachment
        ? {
            ...sourceMsg.attachment,
            id: generateClientId(),
            poll: sourcePoll
              ? {
                  isPoll: true as const,
                  question: sourcePoll.question,
                  allowMultiple: sourcePoll.allowMultiple,
                  closed: false,
                  options: sourcePoll.options.map((opt) => ({
                    id: crypto.randomUUID().slice(0, 12),
                    text: opt.text,
                    votes: [],
                  })),
                }
              : undefined,
            snap: undefined,
          }
        : undefined;

      let sentCount = 0;
      const originName = sourceMsg.forwardedFromName || sourceMsg.senderName;
      for (const target of trimmedTargets) {
        let convId = target.id;
        if (target.kind === 'user') {
          const conv = await adapter.ensureDirectConversation(target.id);
          setConversations((prev) => (prev.some((c) => c.id === conv.id) ? prev : [conv, ...prev]));
          convId = conv.id;
        }
        if (note) {
          const noteMsg = await adapter.sendMessage({
            id: generateClientId(),
            conversationId: convId,
            text: note,
            type: 'text',
            deleteAfterViewing: false,
          });
          setMessages((prev) =>
            prev.some((m) => m.id === noteMsg.id) ? prev : [...prev, { ...noteMsg, pending: false }]
          );
        }
        const confirmed = await adapter.sendMessage({
          id: generateClientId(),
          conversationId: convId,
          text: sourcePoll ? sourcePoll.question : sourceMsg.text,
          type: sourceMsg.type,
          attachment: clonedAttachment
            ? { ...clonedAttachment, id: generateClientId() }
            : undefined,
          deleteAfterViewing: false,
          forwarded: true,
          forwardedFromName: originName,
        });
        setMessages((prev) =>
          prev.some((m) => m.id === confirmed.id) ? prev : [...prev, { ...confirmed, pending: false }]
        );
        sentCount += 1;
      }

      showToast(
        sentCount === 1
          ? `Forwarded to ${trimmedTargets[0].label}.`
          : `Forwarded to ${sentCount} chats.`
      );
    },
    [showToast]
  );

  const handleJumpToMessage = useCallback(
    (conversationIdOrMessageId: string, maybeMessageId?: string) => {
      const convId = maybeMessageId ? conversationIdOrMessageId : activeConversationId;
      const msgId = maybeMessageId || conversationIdOrMessageId;
      if (activeTabRef.current !== 'chat') {
        setChatOriginTab(activeTabRef.current);
      }
      setActiveTab('chat');
      if (convId && convId !== activeConversationId) {
        setActiveConversationId(convId);
      }
      setTimeout(() => {
        const el = document.getElementById(`msg-${msgId}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          setHighlightedMsgId(msgId);
          setTimeout(() => setHighlightedMsgId((cur) => (cur === msgId ? null : cur)), 1400);
        }
      }, 60);
    },
    [activeConversationId]
  );

  const handleApplyAppwrite = (nextConfig: AppwriteConfig, switchToAppwrite: boolean) => {
    setConfig({ ...nextConfig });
    if (switchToAppwrite) setMode('appwrite');
    showToast('Appwrite configuration saved.');
  };

  const handleBackFromChat = useCallback(() => {
    const origin = chatOriginTab;
    setActiveConversationId(null);
    setThreadsOpen(false);
    setInfoOpen(false);
    setInfoInitialTab(undefined);
    setChatOriginTab(null);
    if (origin === 'home' || origin === 'thread' || origin === 'profile') {
      setActiveTab(origin);
    }
  }, [chatOriginTab]);

  // Register Android/browser hardware back button handlers in priority order
  const hasUser = Boolean(currentUser);
  const directHomeChat =
    activeTab === 'chat' && Boolean(activeConversationId) && chatOriginTab === 'home';

  useRegisterBackHandler(
    'tab',
    hasUser && activeTab !== 'home' && !directHomeChat,
    () => {
      setInfoOpen(false);
      setThreadsOpen(false);
      setInfoInitialTab(undefined);
      setChatOriginTab(null);
      setActiveTab('home');
    },
    BACK_PRIORITY.TAB
  );
  useRegisterBackHandler(
    'conversation',
    hasUser && activeTab === 'chat' && Boolean(activeConversationId),
    handleBackFromChat,
    BACK_PRIORITY.CONVERSATION
  );
  useRegisterBackHandler(
    'thread',
    hasUser && activeTab === 'chat' && Boolean(activeThreadParent),
    () => {
      if (activeThreadParent) {
        setActiveConversationId(activeThreadParent.id);
        setInfoOpen(false);
        setInfoInitialTab(undefined);
      }
    },
    BACK_PRIORITY.THREAD
  );
  useRegisterBackHandler(
    'threads-drawer',
    hasUser && threadsOpen,
    () => setThreadsOpen(false),
    BACK_PRIORITY.THREADS_DRAWER
  );
  useRegisterBackHandler(
    'info-drawer',
    hasUser && infoOpen,
    () => {
      setInfoOpen(false);
      setInfoInitialTab(undefined);
    },
    BACK_PRIORITY.INFO_DRAWER
  );
  useRegisterBackHandler(
    'wiki-drawer',
    hasUser && wikiOpen,
    () => setWikiOpen(false),
    BACK_PRIORITY.INFO_DRAWER
  );
  useRegisterBackHandler(
    'side-peek',
    hasUser && Boolean(sidePeekMessageId || sidePeekWikiPageId),
    () => {
      setSidePeekMessageId(null);
      setSidePeekWikiPageId(null);
    },
    BACK_PRIORITY.SIDE_PEEK
  );
  useRegisterBackHandler(
    'setup-modal',
    setupOpen,
    () => setSetupOpen(false),
    BACK_PRIORITY.MODAL
  );
  useRegisterBackHandler(
    'new-chat-modal',
    newChatOpen,
    () => setNewChatOpen(false),
    BACK_PRIORITY.NEW_CHAT
  );
  useRegisterBackHandler(
    'poll-modal',
    hasUser && pollModalOpen && Boolean(activeConversationId),
    () => setPollModalOpen(false),
    BACK_PRIORITY.POLL_MODAL
  );
  useRegisterBackHandler(
    'database-modal',
    hasUser && databaseModalOpen && Boolean(activeConversationId),
    () => setDatabaseModalOpen(false),
    BACK_PRIORITY.DATABASE_MODAL
  );
  useRegisterBackHandler(
    'calendar-event-modal',
    hasUser && calendarEventModal.open,
    () => setCalendarEventModal({ open: false, editingEvent: null }),
    BACK_PRIORITY.MODAL
  );
  useRegisterBackHandler(
    'workspace-hub-modal',
    hasUser && workspaceHubOpen,
    () => setWorkspaceHubOpen(false),
    BACK_PRIORITY.MODAL
  );
  useRegisterBackHandler(
    'schedule-modal',
    hasUser && scheduleModalOpen && Boolean(activeConversationId),
    () => setScheduleModalOpen(false),
    BACK_PRIORITY.SCHEDULE_MODAL
  );
  useRegisterBackHandler(
    'global-search-modal',
    hasUser && globalSearchOpen,
    () => setGlobalSearchOpen(false),
    BACK_PRIORITY.GLOBAL_SEARCH
  );
  useRegisterBackHandler(
    'forward-modal',
    hasUser && Boolean(forwardingMessage),
    () => setForwardingMessage(null),
    BACK_PRIORITY.FORWARD_MODAL
  );
  useRegisterBackHandler(
    'post-modal',
    hasUser && Boolean(activePostModalId),
    () => setActivePostModalId(null),
    BACK_PRIORITY.POST_MODAL
  );
  useRegisterBackHandler(
    'status-viewer',
    hasUser && Boolean(statusViewerAuthorId),
    () => setStatusViewerAuthorId(null),
    BACK_PRIORITY.STATUS_VIEWER
  );
  useRegisterBackHandler(
    'status-composer',
    hasUser && statusComposerOpen,
    () => setStatusComposerOpen(false),
    BACK_PRIORITY.STATUS_COMPOSER
  );
  useRegisterBackHandler(
    'snap-modal',
    hasUser && snapModal.open,
    () =>
      setSnapModal((prev) => ({
        ...prev,
        open: false,
        autoStartCamera: false,
        showRecipientPicker: false,
      })),
    BACK_PRIORITY.SNAP_MODAL
  );
  useRegisterBackHandler(
    'call-fullscreen',
    rtcCall.phase !== 'idle' && !rtcCall.minimized,
    () => rtcCall.setMinimized(true),
    BACK_PRIORITY.CALL_FULLSCREEN
  );
  useRegisterBackHandler(
    'lightbox',
    Boolean(lightbox),
    () => setLightbox(null),
    BACK_PRIORITY.LIGHTBOX
  );

  useAndroidBackNavigation(!booting);

  if (booting) {
    return (
      <div className="h-dvh w-screen flex flex-col items-center justify-center bg-[var(--bg-canvas)] gap-3">
        <Loader2 className="h-6 w-6 animate-spin text-[var(--accent-primary)] dark:text-[var(--accent-primary)]" />
        <p className="text-xs text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">Loading Gvone...</p>
      </div>
    );
  }

  return (
    <>
      {!currentUser ? (
        <AuthScreen
          mode={mode}
          config={config}
          appwriteReady={appwriteReady}
          themeId={themeId}
          prefill={authPrefill}
          savedProfiles={savedProfiles}
          onSelectSavedProfile={(profile) => {
            if (profile.mode === 'local' && mode === 'local') {
              handleSwitchProfile(profile).catch(() => {});
            } else {
              setAuthPrefill({
                email: profile.email || undefined,
                phone: profile.phone || undefined,
                name: profile.name,
              });
            }
          }}
          onSelectTheme={setThemeId}
          onOpenSetup={() => setSetupOpen(true)}
          onSwitchMode={(m) => setMode(m)}
          onRequestPhoneOtp={handleRequestPhoneOtp}
          onVerifyPhoneOtp={handleVerifyPhoneOtp}
          onSignInWithPhone={handleSignInWithPhone}
          onSignIn={handleSignIn}
          onSignUp={handleSignUp}
        />
      ) : (
        <div className="h-dvh w-screen overflow-hidden relative bg-[var(--bg-canvas)]">
          {activeTab === 'home' && (
            <HomeView
              currentUser={currentUser}
              themeId={themeId}
              conversations={conversations}
              messages={messages}
              profiles={profiles}
              profilesMap={profilesMap}
              posts={profilePosts}
              statuses={statuses}
              onOpenChat={(id) => {
                setChatOriginTab('home');
                setActiveConversationId(id);
                setInfoOpen(false);
                setThreadsOpen(false);
                setActiveTab('chat');
              }}
              onJumpToMessage={(convId, msgId) => handleJumpToMessage(convId, msgId)}
              onStarMessage={async (msgId) => {
                await adapterRef.current?.toggleStar(msgId);
              }}
              onStartDirect={handleStartDirect}
              onGoToChats={() => setActiveTab('chat')}
              onGoToThreads={() => setActiveTab('thread')}
              onGoToProfile={() => setActiveTab('profile')}
              onOpenNewChat={() => setNewChatOpen(true)}
              onOpenSetup={() => setSetupOpen(true)}
              onSelectTheme={setThemeId}
              onOpenPost={(post) => setActivePostModalId(post.id)}
              onToggleLikePost={handleToggleLikePost}
              onCreatePost={handleCreatePost}
              onOpenStatusComposer={() => setStatusComposerOpen(true)}
              onOpenStatusViewer={(authorId) => setStatusViewerAuthorId(authorId)}
              onOpenWorkspaceHub={() => setWorkspaceHubOpen(true)}
              onOpenCalendar={handleOpenCalendar}
              openTaskCount={openTaskCount}
            />
          )}

          {activeTab === 'thread' && (
            <ThreadsView
              currentUserId={currentUser.id}
              conversations={conversations}
              messages={messages}
              scheduledMessages={scheduledMessages}
              calendarEvents={calendarEvents}
              profilesMap={profilesMap}
              followedThreadIds={followedThreadSet}
              subTabOverride={threadsSubTabOverride}
              onSubTabOverrideHandled={() => setThreadsSubTabOverride(null)}
              onToggleFollowThread={handleToggleFollowThread}
              onJumpToMessage={(convId, msgId) => handleJumpToMessage(convId, msgId)}
              onOpenChat={(id) => {
                setChatOriginTab('thread');
                setActiveConversationId(id);
                setInfoOpen(false);
                setThreadsOpen(false);
                setActiveTab('chat');
              }}
              onPreviewImage={(src, alt) => setLightbox({ src, alt })}
              onOpenNewEvent={(dateKey) =>
                setCalendarEventModal({ open: true, initialDate: dateKey, editingEvent: null })
              }
              onEditEvent={(event) =>
                setCalendarEventModal({ open: true, initialDate: event.date, editingEvent: event })
              }
              onToggleTaskDone={(messageId, rowId, done) => {
                handleToggleDatabaseRowDone(messageId, rowId, done).catch(() => {});
              }}
              onOpenPageMessage={(msgId) => setSidePeekMessageId(msgId)}
            />
          )}

          {activeTab === 'profile' && (
            <ProfileView
              user={currentUser}
              mode={mode}
              projectId={config.projectId}
              themeId={themeId}
              posts={profilePosts}
              followingCount={activeFollowingCount}
              contactsCount={contactsCount}
              savedProfiles={savedProfiles}
              switchingProfileId={switchingProfileId}
              onSelectTheme={setThemeId}
              onUpdateProfile={handleUpdateProfile}
              onCreatePost={handleCreatePost}
              onOpenPost={(post) => setActivePostModalId(post.id)}
              onToggleLikePost={handleToggleLikePost}
              onSwitchProfile={handleSwitchProfile}
              onAddAccount={handleAddAccount}
              onRemoveSavedProfile={handleRemoveSavedProfile}
              onOpenSetup={() => setSetupOpen(true)}
              notificationPrefs={notificationPrefs}
              notificationPermission={notificationPermission}
              pushSubscribed={pushSubscribed}
              onUpdateNotificationPrefs={handleUpdateNotificationPrefs}
              onToggleDesktopNotifications={handleToggleDesktopNotifications}
              onTestNotification={handleTestNotification}
              onSignOut={handleSignOut}
            />
          )}

          {activeTab === 'chat' && (
            <div
              className={`h-full w-full flex bg-[var(--bg-canvas)] ${
                isResizingSidebar ? 'select-none cursor-col-resize' : ''
              }`}
            >
              {/* Resizable Sidebar (hidden on mobile when a chat is open) */}
              <div
                className={`${activeConversationId ? 'hidden md:flex' : 'flex'} w-full md:w-[var(--sidebar-w)] h-full shrink-0 relative`}
                style={{ '--sidebar-w': `${sidebarWidth}px` } as React.CSSProperties}
              >
                <Sidebar
                  currentUser={currentUser}
                  mode={mode}
                  projectId={config.projectId}
                  connected={connected}
                  themeId={themeId}
                  conversations={conversations}
                  messages={messages}
                  profilesMap={profilesMap}
                  typingByConversation={typingByConversation}
                  activeConversationId={activeConversationId}
                  starredMessages={starredMessages}
                  savedProfiles={savedProfiles}
                  switchingProfileId={switchingProfileId}
                  followedThreadIds={followedThreadSet}
                  threadSortModes={threadSortModes}
                  threadOrders={threadOrders}
                  onToggleFollowThread={handleToggleFollowThread}
                  onSelectConversation={(id) => {
                    setChatOriginTab(null);
                    setActiveConversationId(id);
                    setInfoOpen(false);
                  }}
                  onOpenNewChat={() => setNewChatOpen(true)}
                  onSelectTheme={setThemeId}
                  onOpenSetup={() => setSetupOpen(true)}
                  onUpdateProfile={handleUpdateProfile}
                  onSwitchProfile={handleSwitchProfile}
                  onAddAccount={handleAddAccount}
                  onRemoveSavedProfile={handleRemoveSavedProfile}
                  onJumpToMessage={(convId, msgId) => handleJumpToMessage(convId, msgId)}
                  onSnapProfile={handleOpenSnapForConversation}
                  onOpenGlobalSearch={() => setGlobalSearchOpen(true)}
                  notificationsEnabled={notificationPrefs.enabled}
                  onToggleNotifications={handleToggleNotificationsQuick}
                  showNotificationPrompt={
                    notificationPrefs.enabled &&
                    !notifPromptDismissed &&
                    notificationPermission === 'default'
                  }
                  onEnableSystemNotifications={() => {
                    handleEnableSystemNotificationsFromPrompt().catch(() => {});
                  }}
                  onDismissNotificationPrompt={handleDismissNotificationPrompt}
                  onSignOut={handleSignOut}
                />
                {/* Desktop resize handle */}
                <div
                  role="separator"
                  aria-orientation="vertical"
                  aria-label="Resize conversation sidebar"
                  onMouseDown={startSidebarResize}
                  className={`hidden md:block absolute top-0 right-0 bottom-0 w-1 cursor-col-resize z-20 transition-colors ${
                    isResizingSidebar
                      ? 'bg-[var(--accent-primary)]'
                      : 'bg-transparent hover:bg-[var(--accent-primary)]/50'
                  }`}
                />
              </div>

              {/* Chat Thread + Optional Info / Threads Drawer */}
              <div className={`${activeConversationId ? 'flex' : 'hidden md:flex'} flex-1 min-w-0 h-full relative`}>
                <ChatThread
                  mode={mode}
                  conversation={activeConversation}
                  parentConversation={activeThreadParent}
                  childThreads={childThreads}
                  threadCount={childThreads.length}
                  threadsOpen={threadsOpen}
                  threadMessageCounts={messageCountsByConv}
                  threadUnreadCounts={unreadCountsByConv}
                  followedThreadIds={followedThreadSet}
                  currentUser={currentUser}
                  profilesMap={profilesMap}
                  messages={activeMessages}
                  typingUsers={activeConversationId ? typingByConversation.get(activeConversationId) || [] : []}
                  highlightedMessageId={highlightedMsgId}
                  onBackMobile={handleBackFromChat}
                  onBackToParent={
                    activeThreadParent
                      ? () => {
                          setActiveConversationId(activeThreadParent.id);
                          setInfoOpen(false);
                        }
                      : undefined
                  }
                  onOpenNewChat={() => setNewChatOpen(true)}
                  onToggleInfo={() => {
                    setThreadsOpen(false);
                    setWikiOpen(false);
                    setInfoOpen((v) => !v);
                  }}
                  onToggleThreads={() => {
                    setInfoOpen(false);
                    setWikiOpen(false);
                    setThreadsOpen((v) => !v);
                  }}
                  onToggleWiki={() => {
                    setInfoOpen(false);
                    setThreadsOpen(false);
                    setWikiOpen((v) => !v);
                  }}
                  wikiOpen={wikiOpen}
                  wikiResolvedTitles={wikiIndex.resolvedTitles}
                  wikiResolvedIds={wikiIndex.resolvedIds}
                  backlinkCountsByMessageId={wikiIndex.backlinkCountsByMessageId}
                  wikiLinkOptions={wikiIndex.autocompleteOptions}
                  onOpenWikiLink={handleOpenWikiLink}
                  onOpenThread={(threadId) => {
                    setActiveConversationId(threadId);
                    setInfoOpen(false);
                  }}
                  onToggleFollowThread={handleToggleFollowThread}
                  onSendText={handleSendText}
                  onEditMessage={async (messageId, text) => {
                    await adapterRef.current?.editMessage(messageId, text);
                  }}
                  onDeleteMessage={async (messageId) => {
                    await adapterRef.current?.deleteMessage(messageId);
                  }}
                  onReact={async (messageId, emoji) => {
                    await adapterRef.current?.toggleReaction(messageId, emoji);
                  }}
                  onStar={async (messageId) => {
                    await adapterRef.current?.toggleStar(messageId);
                  }}
                  onUploadAndSend={handleUploadAndSend}
                  onTypingChange={(isTyping) => {
                    if (activeConversationId) {
                      adapterRef.current?.sendTyping(activeConversationId, isTyping).catch(() => {});
                    }
                  }}
                  onPreviewImage={(src, alt) => setLightbox({ src, alt })}
                  onJumpToMessage={(msgId) => handleJumpToMessage(msgId)}
                  onNotify={showToast}
                  onOpenSnapProfile={() => {
                    if (activeConversation) handleOpenSnapForConversation(activeConversation);
                  }}
                  headerSnapStatus={activeHeaderSnapStatus}
                  onOpenSnapMessage={handleOpenSnapMessage}
                  onOpenSnapCamera={() => {
                    if (!activeConversationId) return;
                    setSnapModal({
                      open: true,
                      mode: 'send',
                      conversationId: activeConversationId,
                      snapMessageId: null,
                      isReplay: false,
                    });
                  }}
                  deleteAfterViewing={
                    activeConversation &&
                    (isRssConversation(activeConversation) || isBotConversation(activeConversation))
                      ? false
                      : activeConversationId
                        ? !keepChatsMap[activeConversationId]
                        : true
                  }
                  onToggleDeleteAfterViewing={handleToggleDeleteAfterViewing}
                  onSetDeleteAfterViewing={handleSetDeleteAfterViewing}
                  isRssSyncing={Boolean(activeConversationId && syncingRssIds.includes(activeConversationId))}
                  onSyncRssFeed={
                    activeConversation && isRssConversation(activeConversation)
                      ? () => {
                          handleSyncRssFeed(activeConversation, { maxNew: 8 }).catch(() => {});
                        }
                      : undefined
                  }
                  botThinking={Boolean(activeConversationId && botThinkingIds.includes(activeConversationId))}
                  botHasKey={Boolean(
                    activeConversationId && (botKeyVersion >= 0) && loadBotKey(activeConversationId)
                  )}
                  mcpTools={
                    activeConversationId
                      ? mcpToolsByConv[activeConversationId] || loadCachedMcpTools(activeConversationId)
                      : []
                  }
                  onRefreshMcpTools={
                    activeConversation && isBotConversation(activeConversation)
                      ? () => {
                          handleRefreshMcpTools(activeConversation).catch(() => {});
                        }
                      : undefined
                  }
                  onOpenBotSettings={() => {
                    setThreadsOpen(false);
                    setInfoInitialTab('settings');
                    setInfoOpen(true);
                  }}
                  onPinMessage={handlePinMessage}
                  onVotePoll={handleVotePoll}
                  onClosePoll={handleClosePoll}
                  onOpenPollModal={() => setPollModalOpen(true)}
                  onOpenDatabaseModal={() => setDatabaseModalOpen(true)}
                  onUpdateDatabase={handleUpdateDatabase}
                  onToggleChecklist={handleToggleChecklist}
                  onStartCall={(callType) => handleStartCall(activeConversation, callType)}
                  callBusy={rtcCall.phase !== 'idle'}
                  onOpenPage={handleOpenMessageAsPage}
                  onOpenScheduleModal={(draftText) => {
                    if (!adapterRef.current?.createScheduledMessage) {
                      showToast('Scheduled messages are available in Gvone local server mode.');
                      return;
                    }
                    setScheduleInitialText(draftText);
                    setScheduleModalOpen(true);
                  }}
                  scheduledCountInChat={activeScheduledMessages.length}
                  onForwardMessage={(msg) => setForwardingMessage(msg)}
                />

                <ThreadsDrawer
                  open={threadsOpen}
                  parentConversation={threadRootConversation}
                  activeConversationId={activeConversationId}
                  threads={childThreads}
                  messages={messages}
                  currentUserId={currentUser.id}
                  profilesMap={profilesMap}
                  followedThreadIds={followedThreadSet}
                  sortMode={
                    threadRootConversation ? threadSortModes[threadRootConversation.id] || 'timestamp' : 'timestamp'
                  }
                  customOrder={
                    threadRootConversation ? threadOrders[threadRootConversation.id] : undefined
                  }
                  onChangeSortMode={handleChangeThreadSortMode}
                  onChangeOrder={handleChangeThreadOrder}
                  onResetOrder={handleResetThreadOrder}
                  onClose={() => setThreadsOpen(false)}
                  onSelectConversation={(id) => {
                    setActiveConversationId(id);
                    setInfoOpen(false);
                  }}
                  onCreateThread={handleCreateThread}
                  onToggleFollowThread={handleToggleFollowThread}
                />

                <WikiTreeDrawer
                  open={wikiOpen}
                  wikiIndex={wikiIndex}
                  activePageId={activeSidePeekWikiPage?.id || null}
                  onClose={() => setWikiOpen(false)}
                  onOpenPage={handleOpenWikiPage}
                  onCreatePage={handleCreateWikiPage}
                />

                <InfoDrawer
                  open={infoOpen}
                  conversation={activeConversation}
                  parentConversation={activeThreadParent}
                  parentMessageCount={
                    activeThreadParent ? messageCountsByConv.get(activeThreadParent.id) || 0 : 0
                  }
                  currentUserId={currentUser.id}
                  profilesMap={profilesMap}
                  messages={activeMessages}
                  posts={activePeerPosts}
                  childThreads={childThreads}
                  threadMessageCounts={messageCountsByConv}
                  isFollowed={Boolean(activeConversation && followedThreadSet.has(activeConversation.id))}
                  onToggleFollow={
                    activeConversation
                      ? () => handleToggleFollowThread(activeConversation.id)
                      : undefined
                  }
                  onOpenPost={(post) => setActivePostModalId(post.id)}
                  onOpenThread={(threadId) => {
                    setActiveConversationId(threadId);
                    setInfoOpen(false);
                  }}
                  onOpenConversation={(convId, openInfo) => {
                    setActiveConversationId(convId);
                    setInfoOpen(Boolean(openInfo));
                  }}
                  onStartDirect={(userId) => {
                    setInfoOpen(false);
                    handleStartDirect(userId).catch(() => {});
                  }}
                  onJumpToMessage={(msgId) => {
                    setInfoOpen(false);
                    handleJumpToMessage(msgId);
                  }}
                  onClose={() => {
                    setInfoOpen(false);
                    setInfoInitialTab(undefined);
                  }}
                  initialTab={infoInitialTab}
                  botApiKeyValue={
                    activeConversationId && botKeyVersion >= 0 ? loadBotKey(activeConversationId) : ''
                  }
                  botKeyRemembered={
                    activeConversationId && botKeyVersion >= 0
                      ? isBotKeyRemembered(activeConversationId)
                      : false
                  }
                  onSaveBotKey={(key, remember) => {
                    if (!activeConversationId) return;
                    saveBotKey(activeConversationId, key, remember);
                    setBotKeyVersion((v) => v + 1);
                    showToast(key.trim() ? 'Bot API key saved on this device.' : 'Bot API key cleared.');
                  }}
                  onRemoveBotKey={() => {
                    if (!activeConversationId) return;
                    removeBotKey(activeConversationId);
                    setBotKeyVersion((v) => v + 1);
                    showToast('Bot API key removed from this device.');
                  }}
                  mcpTools={
                    activeConversationId
                      ? mcpToolsByConv[activeConversationId] || loadCachedMcpTools(activeConversationId)
                      : []
                  }
                  onRefreshMcpTools={
                    activeConversation && isBotConversation(activeConversation)
                      ? () => {
                          handleRefreshMcpTools(activeConversation).catch(() => {});
                        }
                      : undefined
                  }
                  onTogglePref={(field, active) => {
                    if (activeConversationId) {
                      adapterRef.current?.toggleConversationPref(activeConversationId, field, active).catch(() => {});
                    }
                  }}
                  onClearChat={() => {
                    if (activeConversationId) {
                      adapterRef.current?.clearConversation(activeConversationId).catch(() => {});
                      showToast('Conversation cleared.');
                    }
                  }}
                  onPreviewImage={(src, alt) => setLightbox({ src, alt })}
                  onOpenPageMessage={(msgId) => setSidePeekMessageId(msgId)}
                />
              </div>
            </div>
          )}

          {/* Minimalist floating pill bottom navigation bar */}
          <FloatingBottomNav
            activeTab={activeTab}
            onChange={(tab) => {
              setActiveTab(tab);
              setChatOriginTab(null);
              setInfoOpen(false);
              setThreadsOpen(false);
            }}
            onOpenCamera={() => {
              const nonRssActive =
                activeConversation && !isRssConversation(activeConversation)
                  ? activeConversation.id
                  : null;
              setSnapModal({
                open: true,
                mode: 'send',
                conversationId: nonRssActive,
                snapMessageId: null,
                isReplay: false,
                autoStartCamera: true,
                showRecipientPicker: true,
              });
            }}
            unreadCount={totalUnreadCount}
            className={activeTab === 'chat' && activeConversationId ? 'hidden md:flex' : 'flex'}
          />
        </div>
      )}

      <AppwriteSetupModal
        open={setupOpen}
        config={config}
        activeMode={mode}
        onClose={() => setSetupOpen(false)}
        onApply={handleApplyAppwrite}
        onUseLocal={() => {
          setMode('local');
          showToast('Switched to Local WebSocket room.');
        }}
      />

      <NewChatModal
        open={newChatOpen}
        currentUserId={currentUser?.id || ''}
        profiles={profiles}
        onClose={() => setNewChatOpen(false)}
        onStartDirect={handleStartDirect}
        onCreateGroup={handleCreateGroup}
        onCreateRss={handleCreateRss}
        onCreateBot={handleCreateBot}
      />

      <LightboxModal
        src={lightbox?.src || null}
        alt={lightbox?.alt || ''}
        onClose={() => setLightbox(null)}
      />

      <PostModal
        post={activePostModal}
        author={activePostModal ? profilesMap.get(activePostModal.authorId) : undefined}
        currentUserId={currentUser?.id || ''}
        onClose={() => setActivePostModalId(null)}
        onToggleLike={handleToggleLikePost}
        onDelete={handleDeletePost}
      />

      <StatusComposerModal
        open={statusComposerOpen && Boolean(currentUser)}
        onClose={() => setStatusComposerOpen(false)}
        onCreateStatus={handleCreateStatus}
      />

      <StatusViewerModal
        groups={statusGroups}
        initialAuthorId={currentUser ? statusViewerAuthorId : null}
        currentUserId={currentUser?.id || ''}
        profilesMap={profilesMap}
        onClose={() => setStatusViewerAuthorId(null)}
        onMarkViewed={handleMarkStatusViewed}
        onToggleLike={handleToggleLikeStatus}
        onDeleteStatus={handleDeleteStatus}
        onReplyToStatus={handleReplyToStatus}
        onAddStatus={() => setStatusComposerOpen(true)}
      />

      <PollComposerModal
        open={pollModalOpen && Boolean(currentUser && activeConversationId)}
        onClose={() => setPollModalOpen(false)}
        onCreatePoll={handleCreatePoll}
      />

      <DatabaseComposerModal
        open={databaseModalOpen && Boolean(currentUser && activeConversationId)}
        onClose={() => setDatabaseModalOpen(false)}
        onCreateDatabase={handleCreateDatabase}
      />

      <NotionSidePeekDrawer
        message={sidePeekMessage}
        wikiPage={activeSidePeekWikiPage}
        wikiIndex={wikiIndex}
        currentUserId={currentUser?.id}
        members={sidePeekMembers}
        canEditDoc={Boolean(sidePeekMessage && currentUser && sidePeekMessage.senderId === currentUser.id)}
        onClose={() => {
          setSidePeekMessageId(null);
          setSidePeekWikiPageId(null);
        }}
        onUpdateDatabase={(messageId, nextDb) => {
          handleUpdateDatabase(messageId, nextDb).catch(() => {});
        }}
        onToggleChecklist={(messageId, nextText) => {
          handleToggleChecklist(messageId, nextText).catch(() => {});
        }}
        onSaveDocText={handleSaveDocText}
        onSaveWikiPage={handleSaveWikiPage}
        onDeleteWikiPage={handleDeleteWikiPage}
        onOpenWikiPage={handleOpenWikiPage}
        onNavigateWikiLink={handleOpenWikiLink}
        onCreateSubPage={(title, parentId) => handleCreateWikiPage(title, parentId)}
        onMovePage={handleMoveWikiPage}
        onJumpToMessage={(convId, msgId) => {
          setSidePeekMessageId(null);
          setSidePeekWikiPageId(null);
          handleJumpToMessage(convId, msgId);
        }}
      />

      <CalendarEventModal
        open={calendarEventModal.open && Boolean(currentUser)}
        initialDate={calendarEventModal.initialDate}
        editingEvent={calendarEventModal.editingEvent}
        currentUserId={currentUser?.id || ''}
        conversations={conversations}
        profilesMap={profilesMap}
        onClose={() => setCalendarEventModal({ open: false, editingEvent: null })}
        onSave={handleSaveCalendarEvent}
        onDelete={handleDeleteCalendarEvent}
      />

      <WorkspaceHubModal
        open={workspaceHubOpen && Boolean(currentUser)}
        currentUserId={currentUser?.id || ''}
        conversations={conversations}
        messages={messages}
        profilesMap={profilesMap}
        onClose={() => setWorkspaceHubOpen(false)}
        onToggleDatabaseRow={(messageId, rowId, done) => {
          handleToggleDatabaseRowDone(messageId, rowId, done).catch(() => {});
        }}
        onToggleChecklistLine={handleToggleChecklistLine}
        onOpenPageMessage={(msgId) => setSidePeekMessageId(msgId)}
        onJumpToMessage={(convId, msgId) => handleJumpToMessage(convId, msgId)}
        onOpenCalendar={handleOpenCalendar}
      />

      <ScheduleMessageModal
        open={scheduleModalOpen && Boolean(currentUser && activeConversationId)}
        initialText={scheduleInitialText}
        scheduledMessages={activeScheduledMessages}
        onClose={() => setScheduleModalOpen(false)}
        onSchedule={handleScheduleMessage}
        onCancelScheduled={handleCancelScheduled}
        onSendNow={handleSendScheduledNow}
      />

      <GlobalSearchModal
        open={globalSearchOpen && Boolean(currentUser)}
        currentUserId={currentUser?.id || ''}
        conversations={conversations}
        messages={messages}
        calendarEvents={calendarEvents}
        profilesMap={profilesMap}
        onClose={() => setGlobalSearchOpen(false)}
        onSelectConversation={(convId) => {
          setActiveConversationId(convId);
          setInfoOpen(false);
          setActiveTab('chat');
        }}
        onJumpToMessage={(convId, msgId) => handleJumpToMessage(convId, msgId)}
        onOpenPageMessage={(msgId) => setSidePeekMessageId(msgId)}
        onOpenCalendar={handleOpenCalendar}
        onOpenNewEvent={() => setCalendarEventModal({ open: true, editingEvent: null })}
        onEditEvent={(ev) =>
          setCalendarEventModal({ open: true, initialDate: ev.date, editingEvent: ev })
        }
        onOpenWorkspaceHub={() => setWorkspaceHubOpen(true)}
        onOpenNewDatabase={activeConversationId ? () => setDatabaseModalOpen(true) : undefined}
      />

      <ForwardMessageModal
        message={currentUser ? forwardingMessage : null}
        currentUserId={currentUser?.id || ''}
        conversations={conversations}
        profiles={profiles}
        profilesMap={profilesMap}
        onClose={() => setForwardingMessage(null)}
        onForward={handleForwardMessage}
      />

      {(() => {
        const snapConv = snapModal.conversationId
          ? conversations.find((c) => c.id === snapModal.conversationId) || null
          : null;
        const snapDisplay =
          snapConv && currentUser
            ? getConversationDisplay(snapConv, currentUser.id, profilesMap)
            : null;
        const snapMsg = snapModal.snapMessageId
          ? messages.find((m) => m.id === snapModal.snapMessageId) || null
          : null;
        const recipientOptions =
          snapModal.showRecipientPicker && currentUser
            ? conversations
                .filter((c) => !isRssConversation(c) && !getThreadParentId(c))
                .map((c) => {
                  const d = getConversationDisplay(c, currentUser.id, profilesMap);
                  return {
                    id: c.id,
                    title: d.title,
                    peer: d.peer,
                    isGroup: c.type === 'group',
                  };
                })
            : undefined;
        return (
          <SnapModal
            open={snapModal.open && Boolean(currentUser)}
            mode={snapModal.mode}
            conversationTitle={snapDisplay?.title || 'Friend'}
            peerUser={snapDisplay?.peer}
            currentUserId={currentUser?.id || ''}
            snapMessage={snapMsg}
            isReplayView={snapModal.isReplay}
            autoStartCamera={Boolean(snapModal.autoStartCamera)}
            recipientOptions={recipientOptions}
            initialSelectedConvIds={
              snapModal.showRecipientPicker && snapModal.conversationId
                ? [snapModal.conversationId]
                : undefined
            }
            onClose={() =>
              setSnapModal((prev) => ({
                ...prev,
                open: false,
                autoStartCamera: false,
                showRecipientPicker: false,
              }))
            }
            onSendSnap={handleSendSnap}
            onRecordView={handleRecordSnapView}
            onSwitchToSend={() =>
              setSnapModal((prev) => ({
                ...prev,
                mode: 'send',
                snapMessageId: null,
                isReplay: false,
              }))
            }
            onSwitchToReplay={(msg) =>
              setSnapModal({
                open: true,
                mode: 'view',
                conversationId: msg.conversationId,
                snapMessageId: msg.id,
                isReplay: true,
                autoStartCamera: false,
                showRecipientPicker: false,
              })
            }
          />
        );
      })()}

      {toast && (
        <div
          role="status"
          className="toast-enter fixed mb-safe-toast left-1/2 -translate-x-1/2 z-50 max-w-[calc(100vw-2rem)] text-center px-4 py-2 rounded-xl bg-[#0D1117]/95 dark:bg-[var(--bg-elevated)]/95 backdrop-blur-md text-[#F0F6FC] text-xs font-medium shadow-[0_8px_24px_rgba(0,0,0,0.35)] border border-white/10"
        >
          {toast}
        </div>
      )}

      <NotificationAlertStack
        alerts={alertItems}
        onDismiss={dismissAlert}
        onCallBack={(alert) => {
          dismissAlert(alert.id);
          if (alert.conversationId) {
            const conv = conversations.find((c) => c.id === alert.conversationId) || null;
            if (conv) {
              setActiveConversationId(conv.id);
              setInfoOpen(false);
              setThreadsOpen(false);
              setActiveTab('chat');
              handleStartCall(conv, alert.callType === 'video' ? 'video' : 'audio');
            }
          }
        }}
        onOpenAlert={(alert) => {
          dismissAlert(alert.id);
          if (alert.isTest) return;
          if (alert.conversationId) {
            if (alert.messageId) {
              handleJumpToMessage(alert.conversationId, alert.messageId);
            } else {
              setActiveConversationId(alert.conversationId);
              setInfoOpen(false);
              setThreadsOpen(false);
              setActiveTab('chat');
            }
          }
        }}
      />

      <CallModal
        phase={rtcCall.phase}
        callInfo={rtcCall.callInfo}
        currentUser={currentUser}
        localStream={rtcCall.localStream}
        remotePeers={rtcCall.remotePeers}
        audioMuted={rtcCall.audioMuted}
        videoEnabled={rtcCall.videoEnabled}
        screenSharing={rtcCall.screenSharing}
        facingMode={rtcCall.facingMode}
        minimized={rtcCall.minimized}
        elapsedSeconds={rtcCall.elapsedSeconds}
        callStatusText={rtcCall.callStatusText}
        onSetMinimized={rtcCall.setMinimized}
        onAccept={() => {
          rtcCall.acceptCall().catch(() => {});
        }}
        onDecline={rtcCall.declineCall}
        onEnd={rtcCall.endCall}
        onToggleMute={rtcCall.toggleMute}
        onToggleCamera={() => {
          rtcCall.toggleCamera().catch(() => {});
        }}
        onFlipCamera={() => {
          rtcCall.flipCamera().catch(() => {});
        }}
        onToggleScreenShare={() => {
          rtcCall.toggleScreenShare().catch(() => {});
        }}
      />

      <OfflineIndicator />
    </>
  );
}
