export type TransportMode = 'appwrite' | 'local';

export interface AppwriteConfig {
  endpoint: string;
  projectId: string;
  databaseId: string;
  profilesCollectionId: string;
  conversationsCollectionId: string;
  messagesCollectionId: string;
  bucketId: string;
}

export interface ChatUser {
  id: string;
  name: string;
  email: string;
  phone?: string;
  about: string;
  avatarUrl: string;
  isOnline: boolean;
  lastSeen: string;
  /** Document $id inside Appwrite profiles collection (when using Appwrite mode) */
  profileDocId?: string;
}

export interface SnapMeta {
  isSnap: true;
  mediaKind: 'image' | 'video';
  /** Maximum views per recipient (1 normally, up to 2 with one replay) */
  maxViews: number;
  /** Number of times each userId has viewed this snap */
  views: Record<string, number>;
  /** Users who have used their single replay */
  replayedBy?: string[];
}

export interface RssItemMeta {
  isRss: true;
  guid: string;
  title: string;
  link: string;
  summary: string;
  sourceName: string;
  imageUrl?: string;
  pubDate?: string;
}

export type BotProvider = 'gemini' | 'openai' | 'mcp';

export interface BotConversationConfig {
  provider: BotProvider;
  botName: string;
  model?: string;
  endpoint?: string;
  systemPrompt?: string;
  mcpRouterProvider?: 'gemini' | 'openai';
  mcpRouterModel?: string;
}

export interface BotMessageMeta {
  isBot: true;
  provider: BotProvider;
  botName: string;
  model?: string;
  toolName?: string;
  isError?: boolean;
}

export interface McpToolSummary {
  name: string;
  description: string;
  inputSchema?: Record<string, unknown>;
}

export interface PollOption {
  id: string;
  text: string;
  votes: string[];
}

export interface PollMeta {
  isPoll: true;
  question: string;
  options: PollOption[];
  allowMultiple: boolean;
  closed?: boolean;
}

export type DatabaseStatusTone = 'neutral' | 'blue' | 'amber' | 'green' | 'red';

export type DatabaseViewMode = 'table' | 'board' | 'calendar';

export type DatabasePriority = 'low' | 'medium' | 'high';

export interface DatabaseStatusOption {
  id: string;
  label: string;
  tone: DatabaseStatusTone;
}

export interface DatabaseRow {
  id: string;
  text: string;
  statusId: string;
  done: boolean;
  date?: string;
  assigneeId?: string;
  priority?: DatabasePriority;
  notes?: string;
  order?: number;
  updatedBy?: string;
  updatedAt?: string;
}

export interface DatabaseMeta {
  isDatabase: true;
  title: string;
  description?: string;
  statuses: DatabaseStatusOption[];
  rows: DatabaseRow[];
  defaultView?: DatabaseViewMode;
  templateId?: string;
  updatedAt?: string;
}

export interface NotionBlockMeta {
  isContent: true;
  align: 'left';
  title?: string;
  templateId?: string;
  updatedAt?: string;
}

export type CalendarEventCategory = 'meeting' | 'deadline' | 'reminder' | 'personal';

export interface CalendarEvent {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  time?: string; // HH:mm
  endTime?: string; // HH:mm
  allDay?: boolean;
  category: CalendarEventCategory;
  description?: string;
  conversationId?: string;
  createdAt: string;
  updatedAt: string;
}

export type CallType = 'audio' | 'video';

export type CallPhase = 'idle' | 'outgoing' | 'incoming' | 'connecting' | 'active';

export type CallLogStatus = 'completed' | 'missed' | 'declined' | 'canceled';

export interface CallLogMeta {
  isCall: true;
  callType: CallType;
  status: CallLogStatus;
  durationSeconds?: number;
}

export interface CallParticipantMeta {
  userId: string;
  name: string;
  avatarUrl?: string;
}

export interface CallSignalSummary {
  callId: string;
  conversationId: string;
  callType: CallType;
  isGroup: boolean;
  conversationTitle: string;
  remoteLabel: string;
  remoteAvatarUrl?: string;
  status: CallLogStatus;
  durationSeconds: number;
}

export interface MessageAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  url: string;
  duration?: number;
  snap?: SnapMeta;
  rss?: RssItemMeta;
  bot?: BotMessageMeta;
  poll?: PollMeta;
  database?: DatabaseMeta;
  notionBlock?: NotionBlockMeta;
  call?: CallLogMeta;
}

export type MessageType = 'text' | 'image' | 'file' | 'audio';

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  text: string;
  type: MessageType;
  attachment?: MessageAttachment;
  replyToId?: string;
  replyPreview?: string;
  replySenderName?: string;
  reactions: Record<string, string[]>;
  readBy: string[];
  starredBy: string[];
  edited: boolean;
  deleted: boolean;
  /** For text messages: disappears after being viewed and leaving the chat (default: true) */
  deleteAfterViewing?: boolean;
  /** User IDs for whom this ephemeral message has already disappeared */
  expiredBy?: string[];
  pinned?: boolean;
  pinnedBy?: string;
  pinnedAt?: string;
  forwarded?: boolean;
  forwardedFromName?: string;
  createdAt: string;
  pending?: boolean;
  failed?: boolean;
}

export interface ScheduledMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  text: string;
  sendAt: string;
  deleteAfterViewing?: boolean;
  poll?: PollMeta;
  createdAt: string;
}

export interface ChatConversation {
  id: string;
  type: 'direct' | 'group';
  title: string;
  description: string;
  avatarUrl: string;
  participantIds: string[];
  directKey: string;
  createdBy: string;
  lastMessageText: string;
  lastMessageSenderId: string;
  lastMessageAt: string;
  lastMessageStatus: 'sent' | 'delivered' | 'read';
  pinnedBy: string[];
  mutedBy: string[];
  archivedBy: string[];
  createdAt: string;
}

export interface TypingState {
  userId: string;
  userName: string;
  expiresAt: number;
}

export interface ProfilePost {
  id: string;
  authorId: string;
  authorName: string;
  caption: string;
  media?: MessageAttachment;
  likes: string[];
  createdAt: string;
}

export type StatusBgKey = 'obsidian' | 'ocean' | 'emerald' | 'sunset' | 'violet' | 'rose';

export interface UserStatus {
  id: string;
  authorId: string;
  authorName: string;
  caption: string;
  media?: MessageAttachment;
  bgColor?: StatusBgKey;
  viewedBy: string[];
  likes: string[];
  createdAt: string;
  expiresAt: string;
}

export type ChatFilterTab = 'all' | 'unread' | 'groups' | 'archived';

export interface RelayCallSignalEnvelope {
  signalId: string;
  type: string;
  fromUserId: string;
  targetUserIds?: string[];
  toUserId?: string;
  payload: Record<string, any>;
  createdAt?: string;
}

export interface RealtimeCallbacks {
  onProfileUpsert: (profile: ChatUser) => void;
  onConversationUpsert: (conversation: ChatConversation) => void;
  onConversationCleared: (conversationId: string, updatedConversation: ChatConversation) => void;
  onMessageCreate: (message: ChatMessage) => void;
  onMessageUpdate: (message: ChatMessage) => void;
  onMessagesRead: (conversationId: string, userId: string, messageIds: string[]) => void;
  onTypingUpdate: (conversationId: string, userId: string, userName: string, isTyping: boolean) => void;
  onProfilePostUpsert?: (post: ProfilePost) => void;
  onProfilePostDelete?: (postId: string) => void;
  onStatusUpsert?: (status: UserStatus) => void;
  onStatusDelete?: (statusId: string) => void;
  onScheduledUpsert?: (scheduled: ScheduledMessage) => void;
  onScheduledDelete?: (scheduledId: string) => void;
  onCallSignal?: (signal: RelayCallSignalEnvelope) => void;
  onConnectionChange: (connected: boolean) => void;
}
