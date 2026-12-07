import type {
  ForwardMosChatMessageRequest,
  ForwardMosChatMessageResponse,
  MosChatConversation,
  MosChatMessage,
  MosChatQuotedMessage,
  MosChatThreadReply,
  MosChatTaskItem,
  MosChatStaffMember,
  MosChatImageAttachment,
  MosChatCustomerCard,
  MosChatPresenceStatus,
  MosChatTaskPriority,
  MosChatWorkflowInstance,
  MosChatWorkflowTemplate,
  MosChatMissionSummary,
  MosChatMissionActionType,
  MosChatThreadMoveMode,
  MosChatReadReceiptEntry,
  MosChatThreadReadReceiptEntry,
  UpdateMosChatTaskRequest,
  SafeAny,
} from '@mos-lab/shared';

export type MosChatMobileView = 'inbox' | 'room' | 'thread';
export type MosChatSidebarFilter = 'all' | 'unread' | 'spaces' | 'dms' | 'pinned';
export type MosChatActiveSubtab = 'chat' | 'tasks' | 'calendar' | 'pinned' | 'files';

export interface MosChatReactionUsersTarget {
  messageId: string;
  replyId?: string;
  reactions?: Record<string, number>;
  reactionUsers?: Record<string, Array<number | string>>;
  initialEmoji?: string;
}

export interface MosChatSeenUsersTarget {
  messageId?: string;
  replyId?: string;
  scopeLabel?: string;
  seenBy: Array<{
    staffId: number;
    displayName: string;
    role: string;
    avatarUrl?: string | null;
    readAt?: string | null;
  }>;
  unseenBy: Array<{
    staffId: number;
    displayName: string;
    role: string;
    avatarUrl?: string | null;
    readAt?: string | null;
  }>;
}

export interface MosChatContextValue {
  // Authentication & Directory
  currentUser: SafeAny;
  staffDirectory: MosChatStaffMember[];
  presence: MosChatPresenceStatus;
  setPresence: (p: MosChatPresenceStatus) => void;

  // Conversations
  conversations: MosChatConversation[];
  activeConvId: string;
  activeConversation: MosChatConversation | null;
  setActiveConvId: (id: string) => void;
  sidebarFilter: MosChatSidebarFilter;
  setSidebarFilter: (f: MosChatSidebarFilter) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  pinnedConvIds: Set<string>;
  isPinnedConversation: (convId: string) => boolean;
  togglePinConversation: (id: string) => Promise<void>;
  markConversationAsRead: (id: string) => Promise<void>;
  startDirectMessage: (staff: MosChatStaffMember) => Promise<string | null>;
  updateSpaceConfig?: (
    id: string,
    payload: { name?: string; subtitle?: string; avatar?: string; color?: string }
  ) => Promise<boolean>;

  // Messages
  messages: MosChatMessage[];
  allMessagesByConv: Record<string, MosChatMessage[]>;
  isLoadingMessages: boolean;
  sendMessage: (
    text: string,
    options?: {
      attachments?: MosChatImageAttachment[];
      customerCard?: MosChatCustomerCard | null;
      targetConvId?: string;
      replyToId?: string;
      replyTo?: MosChatQuotedMessage | null;
    }
  ) => Promise<boolean>;
  reactToMessage: (msgId: string, emoji: string, replyId?: string) => Promise<void>;
  hasUserReacted: (
    target:
      { reactions?: Record<string, number>; reactionUsers?: Record<string, Array<number | string>> } | undefined | null,
    emoji: string
  ) => boolean;
  reactionUsersTarget: MosChatReactionUsersTarget | null;
  openReactionUsersSheet: (
    target: {
      id?: string;
      messageId?: string;
      replyId?: string;
      reactions?: Record<string, number>;
      reactionUsers?: Record<string, Array<number | string>>;
    },
    initialEmoji?: string
  ) => void;
  closeReactionUsersSheet: () => void;
  seenUsersTarget: MosChatSeenUsersTarget | null;
  openSeenUsersSheet: (target: MosChatSeenUsersTarget) => void;
  openSeenUsersSheetForMessage: (msg: MosChatMessage) => void;
  openSeenUsersSheetForReply: (parentMsg: MosChatMessage, reply: MosChatThreadReply) => void;
  closeSeenUsersSheet: () => void;
  getMessageReadBreakdown: (
    conv: MosChatConversation | null | undefined,
    msg: MosChatMessage
  ) => {
    seenBy: MosChatReadReceiptEntry[];
    unseenBy: MosChatReadReceiptEntry[];
  };
  getThreadReplyReadBreakdown: (
    parentMsg: MosChatMessage,
    reply: MosChatThreadReply
  ) => {
    seenBy: MosChatThreadReadReceiptEntry[];
    unseenBy: MosChatThreadReadReceiptEntry[];
  };
  stoppedReadersByMsgId: Record<string, MosChatReadReceiptEntry[]>;
  stoppedReadersByReplyId: Record<string, MosChatThreadReadReceiptEntry[]>;
  togglePinMessage: (msgId: string) => Promise<void>;
  deleteMessage: (msgId: string) => Promise<void>;
  deleteThreadReply: (parentMsgId: string, replyId: string) => Promise<void>;
  editMessage: (msgId: string, newText: string, options?: { replyId?: string }) => Promise<void>;
  buzzMessage: (msgId: string) => Promise<void>;

  // Thread
  activeThreadMsg: MosChatMessage | null;
  setActiveThreadMsg: (msg: MosChatMessage | null) => void;
  threadReplies: MosChatThreadReply[];
  sendThreadReply: (
    text: string,
    options?: { attachments?: MosChatImageAttachment[]; customerCard?: MosChatCustomerCard | null }
  ) => Promise<boolean>;
  moveThreadItem: (params: {
    mode: MosChatThreadMoveMode;
    sourceMessageId: string;
    replyId?: string;
    targetMessageId?: string;
  }) => Promise<boolean>;
  forwardMessage?: (payload: ForwardMosChatMessageRequest) => Promise<ForwardMosChatMessageResponse | null>;
  markThreadAsRead: (convId: string, msgId: string) => Promise<void>;

  // AI Copilot
  isAiThinking: boolean;

  // Tasks & Pinned
  activeSubtab: MosChatActiveSubtab;
  setActiveSubtab: (tab: MosChatActiveSubtab) => void;
  tasks: MosChatTaskItem[];
  pinnedMessages: MosChatMessage[];
  createTask: (
    title: string,
    options?: {
      assigneeStaffId?: string;
      assigneeName?: string;
      dueAt?: string | null;
      priority?: MosChatTaskPriority;
      sourceMessageId?: string;
    }
  ) => Promise<boolean>;
  toggleTaskDone: (taskId: string, done: boolean) => Promise<void>;
  updateTask: (taskId: string, payload: UpdateMosChatTaskRequest) => Promise<boolean>;
  deleteTask: (taskId: string) => Promise<boolean>;
  acceptNegotiatedDeadline: (task: MosChatTaskItem) => Promise<boolean>;
  rejectNegotiatedDeadline: (task: MosChatTaskItem) => Promise<boolean>;
  dispatchMissionFromTask: (
    task: MosChatTaskItem,
    payload: { title?: string; type?: 'BUG' | 'FEATURE'; note?: string }
  ) => Promise<SafeAny>;
  executeMissionAction: (
    mission: MosChatMissionSummary,
    action: MosChatMissionActionType,
    feedback?: string
  ) => Promise<SafeAny>;

  // Workflows
  workflowTemplates: MosChatWorkflowTemplate[];
  workflowInstances: MosChatWorkflowInstance[];
  triggerWorkflow: (templateCode: string, title?: string, formData?: Record<string, unknown>) => Promise<boolean>;

  // Mobile Navigation & Interaction
  mobileView: MosChatMobileView;
  setMobileView: (view: MosChatMobileView) => void;
  selectedMsgForAction: MosChatMessage | null;
  setSelectedMsgForAction: (msg: MosChatMessage | null) => void;
  replyingToMessage: MosChatMessage | null;
  setReplyingToMessage: (msg: MosChatMessage | null) => void;

  // Unread & Notifications
  totalUnreadCount: number;
  totalTaskCount: number;

  // Space Management
  addMemberToSpace: (staffId: number | number[], spaceId?: string) => Promise<MosChatConversation | null>;
  removeMemberFromSpace?: (staffId: number, spaceId?: string) => Promise<MosChatConversation | null>;
  updateMemberNickname?: (staffId: number, nickname: string, spaceId?: string) => Promise<boolean>;

  // Refresh & AI
  resetAiChat?: () => Promise<void>;
  /** Permalink: load one AI Copilot session by id (mobile supports the owner's own sessions only). */
  openAiSessionById?: (sessionId: string) => Promise<boolean>;
  refresh: () => Promise<void>;

  // Smart Emoji Usage
  frequentEmojis?: string[];
  quickReactionEmojis?: string[];
  recordEmojiUsed?: (emoji: string) => void;
  resetEmojiUsage?: () => void;

  // Customer Detail Drawer Integration
  openCustomerDetail?: (customerId: number) => void;
}
