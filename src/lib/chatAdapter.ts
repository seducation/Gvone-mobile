import type {
  ChatConversation,
  ChatMessage,
  ChatUser,
  DatabaseMeta,
  MessageAttachment,
  MessageType,
  PollMeta,
  ProfilePost,
  RealtimeCallbacks,
  RelayCallSignalEnvelope,
  ScheduledMessage,
  StatusBgKey,
  UserStatus,
} from '../types/chat';

export interface AuthBootstrapResult {
  user: ChatUser;
  profiles: ChatUser[];
  conversations: ChatConversation[];
  messages: ChatMessage[];
  scheduledMessages?: ScheduledMessage[];
}

export interface SendMessageInput {
  id: string;
  conversationId: string;
  text: string;
  type: MessageType;
  attachment?: MessageAttachment;
  replyToId?: string;
  replyPreview?: string;
  replySenderName?: string;
  deleteAfterViewing?: boolean;
  forwarded?: boolean;
  forwardedFromName?: string;
}

export interface ChatAdapter {
  mode: 'appwrite' | 'local';
  restoreSession: () => Promise<AuthBootstrapResult | null>;
  requestPhoneOtp: (phone: string) => Promise<{ tokenId: string }>;
  verifyPhoneOtp: (tokenId: string, secret: string, name?: string) => Promise<AuthBootstrapResult>;
  signInWithPhone: (phone: string, name?: string) => Promise<AuthBootstrapResult>;
  signIn: (email: string, password: string) => Promise<AuthBootstrapResult>;
  signUp: (name: string, email: string, password: string) => Promise<AuthBootstrapResult>;
  signOut: () => Promise<void>;
  updateProfile: (name: string, about: string) => Promise<ChatUser>;
  ensureDirectConversation: (targetUserId: string) => Promise<ChatConversation>;
  createGroupConversation: (title: string, description: string, participantIds: string[]) => Promise<ChatConversation>;
  createThreadConversation: (
    parentConversationId: string,
    title: string,
    starterMessage?: string
  ) => Promise<ChatConversation>;
  createRssConversation?: (
    title: string,
    feedUrl: string,
    participantIds: string[]
  ) => Promise<ChatConversation>;
  createBotConversation?: (
    title: string,
    configJson: string,
    participantIds: string[]
  ) => Promise<ChatConversation>;
  getFollowedThreadIds?: () => Promise<string[]>;
  setThreadFollowed?: (threadId: string, followed: boolean) => Promise<string[]>;
  toggleConversationPref: (
    conversationId: string,
    field: 'pinnedBy' | 'mutedBy' | 'archivedBy',
    active: boolean
  ) => Promise<void>;
  clearConversation: (conversationId: string) => Promise<void>;
  sendMessage: (input: SendMessageInput) => Promise<ChatMessage>;
  editMessage: (messageId: string, text: string) => Promise<void>;
  deleteMessage: (messageId: string) => Promise<void>;
  toggleReaction: (messageId: string, emoji: string) => Promise<void>;
  toggleStar: (messageId: string) => Promise<void>;
  togglePinMessage?: (messageId: string) => Promise<void>;
  votePoll?: (messageId: string, optionId: string) => Promise<void>;
  closePoll?: (messageId: string) => Promise<void>;
  updateDatabase?: (messageId: string, database: DatabaseMeta) => Promise<void>;
  listScheduledMessages?: () => Promise<ScheduledMessage[]>;
  createScheduledMessage?: (input: {
    conversationId: string;
    text: string;
    sendAt: string;
    deleteAfterViewing?: boolean;
    poll?: PollMeta;
  }) => Promise<ScheduledMessage>;
  cancelScheduledMessage?: (scheduledId: string) => Promise<void>;
  sendScheduledNow?: (scheduledId: string) => Promise<ChatMessage | null>;
  markConversationRead: (conversationId: string) => Promise<void>;
  recordSnapView?: (messageId: string, action: 'view' | 'replay') => Promise<ChatMessage | null>;
  expireViewedMessages?: (conversationId: string, messageIds: string[]) => Promise<void>;
  sendTyping: (conversationId: string, isTyping: boolean) => Promise<void>;
  uploadAttachment: (file: File, duration?: number) => Promise<MessageAttachment>;
  listProfilePosts?: () => Promise<ProfilePost[]>;
  createProfilePost?: (caption: string, file?: File) => Promise<ProfilePost>;
  toggleLikeProfilePost?: (postId: string) => Promise<ProfilePost | null>;
  deleteProfilePost?: (postId: string) => Promise<void>;
  listStatuses?: () => Promise<UserStatus[]>;
  createStatus?: (input: { caption: string; file?: File; bgColor?: StatusBgKey }) => Promise<UserStatus>;
  markStatusViewed?: (statusId: string) => Promise<UserStatus | null>;
  toggleLikeStatus?: (statusId: string) => Promise<UserStatus | null>;
  deleteStatus?: (statusId: string) => Promise<void>;
  sendCallSignal?: (signal: RelayCallSignalEnvelope) => Promise<void>;
  subscribe: (callbacks: RealtimeCallbacks) => () => void;
  disconnect: () => void;
}
