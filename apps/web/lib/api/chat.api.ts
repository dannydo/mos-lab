import type {
  ActionMosChatMissionRequest,
  ActionMosChatMissionResponse,
  ActionMosChatWorkflowInstanceRequest,
  ActionMosChatWorkflowInstanceResponse,
  BuzzMosChatMessageRequest,
  BuzzMosChatMessageResponse,
  CompleteMosChatVideoUploadRequest,
  CompleteMosChatVideoUploadResponse,
  CreateMosChatConversationRequest,
  CreateMosChatMessageRequest,
  CreateMosChatMissionRequest,
  CreateMosChatMissionResponse,
  CreateMosChatTaskRequest,
  CreateMosChatThreadReplyRequest,
  CreateMosChatWorkflowInstanceRequest,
  CreateMosChatWorkflowInstanceResponse,
  DeleteMosChatMessageRequest,
  DeleteMosChatTaskResponse,
  EditMosChatMessageRequest,
  ExtractMosChatChecklistResponse,
  ForwardMosChatMessageRequest,
  ForwardMosChatMessageResponse,
  InitMosChatVideoUploadRequest,
  InitMosChatVideoUploadResponse,
  MarkConversationAsUnreadResponse,
  MarkThreadAsReadResponse,
  MosChatAccessConfig,
  MosChatBootstrapResponse,
  MosChatUnreadSummaryResponse,
  MosChatConversation,
  MosChatDeltaSyncResponse,
  MosChatMessage,
  MosChatPaginatedMessagesQuery,
  MosChatPaginatedMessagesResponse,
  MosChatTaskItem,
  MosChatThreadReply,
  MosChatUserSidebarPrefs,
  MosChatWorkflowInstance,
  MosChatWorkflowTemplate,
  MoveMosChatThreadItemRequest,
  MoveMosChatThreadItemResponse,
  RestoreMosChatMessageRequest,
  SafeAny,
  SaveThreadAsWorkflowTemplateRequest,
  SaveThreadAsWorkflowTemplateResponse,
  SearchMosChatMessagesQuery,
  SearchMosChatMessagesResponse,
  SharedMosChatMissionPreview,
  ShareMosChatMissionRequest,
  ShareMosChatMissionResponse,
  MosChatSearchResultItem,
  MosChatGoogleWorkspacePreviewQuery,
  MosChatGoogleWorkspacePreviewResponse,
  EndMosChatVoiceCallResponse,
  ListActiveMosChatVoiceCallsResponse,
  MosChatPushConfigResponse,
  MosChatVoiceCallSession,
  MuteMosChatVoiceCallRequest,
  RespondMosChatVoiceCallRequest,
  RespondMosChatVoiceCallResponse,
  SignalMosChatVoiceCallRequest,
  StartMosChatVoiceCallRequest,
  StartMosChatVoiceCallResponse,
  SubscribeMosChatPushRequest,
  ListMosChatGoogleDriveAccountsResponse,
  StartMosChatGoogleDriveOAuthRequest,
  StartMosChatGoogleDriveOAuthResponse,
  SyncMosChatGoogleDriveRequest,
  SyncMosChatGoogleDriveResponse,
  SubmitMosChatGoogleDriveAccessDecisionRequest,
  SubmitMosChatGoogleDriveCommentReplyRequest,
  MosChatGoogleDriveEventActionResponse,
  SubscribeMosChatPushResponse,
  UnsubscribeMosChatPushRequest,
  UnsubscribeMosChatPushResponse,
  TogglePinConversationResponse,
  UpdateMosChatAccessConfigRequest,
  UpdateMosChatNicknameRequest,
  UpdateMosChatSpaceConfigRequest,
  UpdateMosChatTaskRequest,
  UploadMosChatFileRequest,
  UploadMosChatFileResponse,
  UploadMosChatImageRequest,
  UploadMosChatImageResponse,
  UploadMosChatVideoChunkResponse,
} from '@mos-lab/shared';
import { api, dedupeApiGet, invalidateApiGetCache, ApiRequestOptions } from './base';
import { getYouTubeMetadata } from './youtube.api';

export const chatApi = {
  chat: {
    getYouTubeMetadata,
    bootstrap: async (
      params?: { sinceVersion?: number; messageLimit?: number },
      options?: ApiRequestOptions
    ): Promise<MosChatBootstrapResponse> => {
      const query: Record<string, string> = {};
      if (params?.sinceVersion) query.sinceVersion = String(params.sinceVersion);
      if (params?.messageLimit !== undefined) query.messageLimit = String(params.messageLimit);
      const res = await dedupeApiGet<MosChatBootstrapResponse>(
        '/chat/bootstrap',
        Object.keys(query).length > 0 ? query : undefined,
        2500,
        options
      );
      return res;
    },
    getUnreadSummary: async (options?: ApiRequestOptions): Promise<MosChatUnreadSummaryResponse> => {
      return dedupeApiGet<MosChatUnreadSummaryResponse>('/chat/unread-summary', undefined, 2000, options);
    },
    syncDelta: async (since?: string, options?: ApiRequestOptions): Promise<MosChatDeltaSyncResponse> => {
      return dedupeApiGet<MosChatDeltaSyncResponse>('/chat/sync', since ? { since } : undefined, 1500, options);
    },
    listConversationMessages: async (
      conversationId: string,
      params?: MosChatPaginatedMessagesQuery,
      options?: ApiRequestOptions
    ): Promise<MosChatPaginatedMessagesResponse> => {
      const query: Record<string, string> = {};
      if (params?.before) query.before = params.before;
      if (params?.after) query.after = params.after;
      if (params?.limit != null) query.limit = String(params.limit);
      return dedupeApiGet<MosChatPaginatedMessagesResponse>(
        `/chat/conversations/${encodeURIComponent(conversationId)}/messages`,
        Object.keys(query).length > 0 ? query : undefined,
        1500,
        options
      );
    },
    getAccessConfig: async (
      options?: ApiRequestOptions
    ): Promise<{ success: boolean; accessConfig: MosChatAccessConfig; canAccessChat: boolean }> => {
      return dedupeApiGet('/chat/access-config', undefined, 2500, options);
    },
    updateAccessConfig: async (
      payload: UpdateMosChatAccessConfigRequest
    ): Promise<{ success: boolean; accessConfig: MosChatAccessConfig }> => {
      const res = await api.put('/chat/access-config', payload);
      invalidateApiGetCache(['/chat/bootstrap', '/chat/access-config']);
      return res.data;
    },
    updateUserPrefs: async (
      payload: Partial<MosChatUserSidebarPrefs>
    ): Promise<{ success: boolean; userPrefs: MosChatUserSidebarPrefs }> => {
      const res = await api.put('/chat/user-prefs', payload);
      invalidateApiGetCache(['/chat/bootstrap']);
      return res.data;
    },
    markAsRead: async (
      conversationId: string
    ): Promise<{
      success: boolean;
      unreadCount: number;
      userPrefs: MosChatUserSidebarPrefs;
      conversation?: MosChatConversation;
    }> => {
      const res = await api.post(`/chat/conversations/${encodeURIComponent(conversationId)}/read`);
      invalidateApiGetCache(['/chat/bootstrap']);
      return res.data;
    },
    markThreadAsRead: async (conversationId: string, messageId: string): Promise<MarkThreadAsReadResponse> => {
      const res = await api.post(
        `/chat/conversations/${encodeURIComponent(conversationId)}/threads/${encodeURIComponent(messageId)}/read`
      );
      invalidateApiGetCache(['/chat/bootstrap']);
      return res.data;
    },
    markAsUnread: async (conversationId: string): Promise<MarkConversationAsUnreadResponse> => {
      const res = await api.post(`/chat/conversations/${encodeURIComponent(conversationId)}/unread`);
      invalidateApiGetCache(['/chat/bootstrap']);
      return res.data;
    },
    togglePinConversation: async (conversationId: string, pinned?: boolean): Promise<TogglePinConversationResponse> => {
      const res = await api.post(
        `/chat/conversations/${encodeURIComponent(conversationId)}/pin`,
        typeof pinned === 'boolean' ? { pinned } : {}
      );
      invalidateApiGetCache(['/chat/bootstrap']);
      return res.data;
    },
    uploadImage: async (payload: UploadMosChatImageRequest): Promise<UploadMosChatImageResponse> => {
      const res = await api.post('/chat/upload-image', payload);
      return res.data;
    },
    uploadFile: async (payload: UploadMosChatFileRequest): Promise<UploadMosChatFileResponse> => {
      const res = await api.post('/chat/upload-file', payload);
      return res.data;
    },
    uploadVideo: async (
      formData: FormData,
      onUploadProgress?: (progressEvent: SafeAny) => void
    ): Promise<UploadMosChatImageResponse> => {
      const res = await api.post('/chat/upload-video', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 300_000,
        onUploadProgress,
      });
      return res.data;
    },
    initVideoUpload: async (payload: InitMosChatVideoUploadRequest): Promise<InitMosChatVideoUploadResponse> => {
      const res = await api.post('/chat/upload-video/init', payload, {
        timeout: 30_000,
      });
      return res.data;
    },
    uploadVideoChunk: async (
      uploadId: string,
      chunkIndex: number,
      chunkBlob: Blob,
      options?: {
        signal?: AbortSignal;
        onUploadProgress?: (progressEvent: SafeAny) => void;
      }
    ): Promise<UploadMosChatVideoChunkResponse> => {
      const formData = new FormData();
      formData.append('file', chunkBlob, `chunk-${chunkIndex}.part`);
      const res = await api.post(
        `/chat/upload-video/${encodeURIComponent(uploadId)}/chunk?chunkIndex=${chunkIndex}`,
        formData,
        {
          headers: { 'Content-Type': 'multipart/form-data' },
          timeout: 120_000,
          signal: options?.signal,
          onUploadProgress: options?.onUploadProgress,
        }
      );
      return res.data;
    },
    completeVideoUpload: async (
      uploadId: string,
      payload?: CompleteMosChatVideoUploadRequest,
      options?: { signal?: AbortSignal }
    ): Promise<CompleteMosChatVideoUploadResponse> => {
      const res = await api.post(`/chat/upload-video/${encodeURIComponent(uploadId)}/complete`, payload || {}, {
        timeout: 60_000,
        signal: options?.signal,
      });
      return res.data;
    },
    abortVideoUpload: async (uploadId: string): Promise<{ success: boolean }> => {
      const res = await api.delete(`/chat/upload-video/${encodeURIComponent(uploadId)}`, {
        timeout: 15_000,
      });
      return res.data;
    },
    sendMessage: async (
      payload: CreateMosChatMessageRequest
    ): Promise<{ success: boolean; message: MosChatMessage; conversation: MosChatConversation }> => {
      const res = await api.post('/chat/messages', payload);
      invalidateApiGetCache(['/chat/bootstrap']);
      return res.data;
    },
    sendThreadReply: async (
      payload: CreateMosChatThreadReplyRequest
    ): Promise<{
      success: boolean;
      reply: MosChatThreadReply;
      message: MosChatMessage;
      conversation?: MosChatConversation;
    }> => {
      const res = await api.post('/chat/threads', payload);
      invalidateApiGetCache(['/chat/bootstrap']);
      return res.data;
    },
    moveThreadItem: async (payload: MoveMosChatThreadItemRequest): Promise<MoveMosChatThreadItemResponse> => {
      const res = await api.post('/chat/threads/move', payload);
      invalidateApiGetCache(['/chat/bootstrap', '/bug-reports/inbox']);
      return res.data;
    },
    forwardMessage: async (payload: ForwardMosChatMessageRequest): Promise<ForwardMosChatMessageResponse> => {
      const res = await api.post('/chat/messages/forward', payload);
      invalidateApiGetCache(['/chat/bootstrap']);
      return res.data;
    },
    reactToMessage: async (
      messageId: string,
      conversationId: string,
      emoji: string,
      replyId?: string
    ): Promise<{
      success: boolean;
      reactions: Record<string, number>;
      reactionUsers?: Record<string, Array<number | string>>;
    }> => {
      const res = await api.post(`/chat/messages/${encodeURIComponent(messageId)}/reaction`, {
        conversationId,
        emoji,
        replyId,
      });
      invalidateApiGetCache(['/chat/bootstrap']);
      return res.data;
    },
    togglePinMessage: async (
      messageId: string,
      conversationId: string
    ): Promise<{ success: boolean; pinned: boolean }> => {
      const res = await api.post(`/chat/messages/${encodeURIComponent(messageId)}/pin`, {
        conversationId,
      });
      invalidateApiGetCache(['/chat/bootstrap']);
      return res.data;
    },
    buzzMessage: async (messageId: string, payload: BuzzMosChatMessageRequest): Promise<BuzzMosChatMessageResponse> => {
      const res = await api.post(`/chat/messages/${encodeURIComponent(messageId)}/buzz`, payload);
      invalidateApiGetCache(['/chat/bootstrap']);
      return res.data;
    },
    editMessage: async (
      messageId: string,
      payload: EditMosChatMessageRequest
    ): Promise<{ success: boolean; message: MosChatMessage; target?: SafeAny }> => {
      const res = await api.put(`/chat/messages/${encodeURIComponent(messageId)}`, payload);
      invalidateApiGetCache(['/chat/bootstrap']);
      return res.data;
    },
    deleteMessage: async (
      messageId: string,
      payload: DeleteMosChatMessageRequest
    ): Promise<{ success: boolean; message: MosChatMessage; target?: SafeAny }> => {
      const res = await api.delete(`/chat/messages/${encodeURIComponent(messageId)}`, {
        data: payload,
        params: payload,
      });
      invalidateApiGetCache(['/chat/bootstrap']);
      return res.data;
    },
    restoreMessage: async (
      messageId: string,
      payload: RestoreMosChatMessageRequest
    ): Promise<{ success: boolean; message: MosChatMessage; target?: SafeAny }> => {
      const res = await api.post(`/chat/messages/${encodeURIComponent(messageId)}/restore`, payload);
      invalidateApiGetCache(['/chat/bootstrap']);
      return res.data;
    },
    createTask: async (
      payload: CreateMosChatTaskRequest
    ): Promise<{ success: boolean; task: MosChatTaskItem; conversation: MosChatConversation }> => {
      const res = await api.post('/chat/tasks', payload);
      invalidateApiGetCache(['/chat/bootstrap']);
      return res.data;
    },
    updateTask: async (
      taskId: string,
      payload: UpdateMosChatTaskRequest
    ): Promise<{ success: boolean; task: MosChatTaskItem }> => {
      const res = await api.patch(`/chat/tasks/${encodeURIComponent(taskId)}`, payload);
      invalidateApiGetCache(['/chat/bootstrap', '/calendar/events']);
      return res.data;
    },
    deleteTask: async (taskId: string): Promise<DeleteMosChatTaskResponse> => {
      const res = await api.delete(`/chat/tasks/${encodeURIComponent(taskId)}`);
      invalidateApiGetCache(['/chat/bootstrap']);
      return res.data;
    },
    extractChecklist: async (
      messageId: string,
      payload?: { conversationId?: string; taskId?: string }
    ): Promise<ExtractMosChatChecklistResponse> => {
      const res = await api.post(`/chat/threads/${encodeURIComponent(messageId)}/extract-checklist`, payload || {});
      return res.data;
    },
    createConversation: async (
      payload: CreateMosChatConversationRequest
    ): Promise<{ success: boolean; conversation: MosChatConversation }> => {
      const res = await api.post('/chat/conversations', payload);
      invalidateApiGetCache(['/chat/bootstrap']);
      return res.data;
    },
    updateSpaceConfig: async (
      conversationId: string,
      payload: UpdateMosChatSpaceConfigRequest
    ): Promise<{ success: boolean; conversation: MosChatConversation }> => {
      const res = await api.patch(`/chat/conversations/${encodeURIComponent(conversationId)}`, payload);
      invalidateApiGetCache(['/chat/bootstrap']);
      return res.data;
    },
    addMember: async (
      conversationId: string,
      staffIdOrIds: number | number[]
    ): Promise<{ success: boolean; conversation: MosChatConversation }> => {
      const payload = Array.isArray(staffIdOrIds) ? { staffIds: staffIdOrIds } : { staffId: staffIdOrIds };
      const res = await api.post(`/chat/conversations/${encodeURIComponent(conversationId)}/members`, payload);
      invalidateApiGetCache(['/chat/bootstrap']);
      return res.data;
    },
    removeMember: async (
      conversationId: string,
      staffId: number
    ): Promise<{ success: boolean; conversation: MosChatConversation }> => {
      const res = await api.delete(
        `/chat/conversations/${encodeURIComponent(conversationId)}/members/${encodeURIComponent(String(staffId))}`
      );
      invalidateApiGetCache(['/chat/bootstrap']);
      return res.data;
    },
    updateNickname: async (
      conversationId: string,
      payload: UpdateMosChatNicknameRequest
    ): Promise<{
      success: boolean;
      conversation: MosChatConversation;
      memberNicknames: Record<string, string>;
    }> => {
      const res = await api.put(`/chat/conversations/${encodeURIComponent(conversationId)}/nickname`, payload);
      invalidateApiGetCache(['/chat/bootstrap']);
      return res.data;
    },
    getMissionReview: async (reportId: number): Promise<import('@mos-lab/shared').MissionReview | null> => {
      const res = await api.get('/bug-reports/' + reportId + '/mission-review');
      return res.data.data;
    },
    analyzeMission: async (
      payload: CreateMosChatMissionRequest & { revisionId?: number }
    ): Promise<import('@mos-lab/shared').MissionBrief> => {
      const res = await api.post('/chat/missions/analyze', payload, { timeout: 25000 });
      return res.data.data;
    },
    createMission: async (payload: CreateMosChatMissionRequest): Promise<CreateMosChatMissionResponse> => {
      const res = await api.post('/chat/missions', payload);
      invalidateApiGetCache(['/chat/bootstrap', '/bug-reports/inbox']);
      return res.data;
    },
    missionAction: async (
      reportId: number,
      payload: ActionMosChatMissionRequest
    ): Promise<ActionMosChatMissionResponse> => {
      const res = await api.post(`/chat/missions/${encodeURIComponent(String(reportId))}/action`, payload);
      invalidateApiGetCache(['/chat/bootstrap', '/bug-reports/inbox']);
      return res.data;
    },
    shareMission: async (payload: ShareMosChatMissionRequest): Promise<ShareMosChatMissionResponse> => {
      const res = await api.post('/chat/missions/share', payload);
      invalidateApiGetCache(['/chat/bootstrap']);
      return res.data;
    },
    getSharedMissionPreview: async (
      reportId: number,
      options?: ApiRequestOptions
    ): Promise<{ success: boolean; data: SharedMosChatMissionPreview }> => {
      return dedupeApiGet(`/chat/missions/${encodeURIComponent(String(reportId))}/preview`, undefined, 5000, options);
    },
    listWorkflows: async (
      options?: ApiRequestOptions
    ): Promise<{ success: boolean; templates: MosChatWorkflowTemplate[]; instances: MosChatWorkflowInstance[] }> => {
      return dedupeApiGet('/chat/workflows', undefined, 2500, options);
    },
    createWorkflowInstance: async (
      payload: CreateMosChatWorkflowInstanceRequest
    ): Promise<CreateMosChatWorkflowInstanceResponse> => {
      const res = await api.post('/chat/workflows/instances', payload);
      invalidateApiGetCache(['/chat/bootstrap', '/chat/workflows']);
      return res.data;
    },
    actionWorkflowInstance: async (
      instanceId: string,
      payload: ActionMosChatWorkflowInstanceRequest
    ): Promise<ActionMosChatWorkflowInstanceResponse> => {
      const res = await api.post(`/chat/workflows/instances/${encodeURIComponent(instanceId)}/action`, payload);
      invalidateApiGetCache(['/chat/bootstrap', '/chat/workflows']);
      return res.data;
    },
    saveThreadAsWorkflowTemplate: async (
      payload: SaveThreadAsWorkflowTemplateRequest
    ): Promise<SaveThreadAsWorkflowTemplateResponse> => {
      const res = await api.post('/chat/workflows/templates/from-thread', payload);
      invalidateApiGetCache(['/chat/bootstrap', '/chat/workflows']);
      return res.data;
    },
    searchMessages: async (
      params: SearchMosChatMessagesQuery,
      options?: ApiRequestOptions
    ): Promise<SearchMosChatMessagesResponse> => {
      return dedupeApiGet<SearchMosChatMessagesResponse>(
        '/chat/messages/search',
        params as unknown as Record<string, string | number | boolean | undefined>,
        500,
        options
      );
    },
    listActiveCalls: async (): Promise<ListActiveMosChatVoiceCallsResponse> => {
      const res = await api.get('/chat/calls/active');
      return res.data;
    },
    startCall: async (payload: StartMosChatVoiceCallRequest): Promise<StartMosChatVoiceCallResponse> => {
      const res = await api.post('/chat/calls/start', payload);
      invalidateApiGetCache(['/chat/calls/active']);
      return res.data;
    },
    respondCall: async (
      callId: string,
      payload: RespondMosChatVoiceCallRequest
    ): Promise<RespondMosChatVoiceCallResponse> => {
      const res = await api.post(`/chat/calls/${encodeURIComponent(callId)}/respond`, payload);
      invalidateApiGetCache(['/chat/calls/active', '/chat/bootstrap']);
      return res.data;
    },
    signalCall: async (callId: string, payload: SignalMosChatVoiceCallRequest): Promise<{ success: boolean }> => {
      const res = await api.post(`/chat/calls/${encodeURIComponent(callId)}/signal`, payload);
      return res.data;
    },
    muteCall: async (
      callId: string,
      payload: MuteMosChatVoiceCallRequest
    ): Promise<{ success: boolean; call: MosChatVoiceCallSession }> => {
      const res = await api.post(`/chat/calls/${encodeURIComponent(callId)}/mute`, payload);
      return res.data;
    },
    endCall: async (callId: string): Promise<EndMosChatVoiceCallResponse> => {
      const res = await api.post(`/chat/calls/${encodeURIComponent(callId)}/end`, {});
      invalidateApiGetCache(['/chat/calls/active', '/chat/bootstrap']);
      return res.data;
    },
    getPushConfig: async (): Promise<MosChatPushConfigResponse> => {
      const res = await api.get('/chat/push/config');
      return res.data;
    },
    subscribePush: async (payload: SubscribeMosChatPushRequest): Promise<SubscribeMosChatPushResponse> => {
      const res = await api.post('/chat/push/subscribe', payload);
      return res.data;
    },
    unsubscribePush: async (payload: UnsubscribeMosChatPushRequest): Promise<UnsubscribeMosChatPushResponse> => {
      const res = await api.post('/chat/push/unsubscribe', payload);
      return res.data;
    },
    sendTestPush: async (payload?: {
      title?: string;
      body?: string;
      conversationId?: string;
    }): Promise<{ success: boolean; sent: number; failed: number }> => {
      const res = await api.post('/chat/push/test', payload || {});
      return res.data;
    },
    previewGoogleWorkspace: async (
      params: MosChatGoogleWorkspacePreviewQuery,
      options?: ApiRequestOptions
    ): Promise<MosChatGoogleWorkspacePreviewResponse> => {
      const query: Record<string, string> = { url: params.url };
      if (params.conversationId) query.conversationId = params.conversationId;
      if (params.messageId) query.messageId = params.messageId;
      if (params.gid) query.gid = params.gid;
      if (params.range) query.range = params.range;
      if (params.refresh) query.refresh = 'true';
      return dedupeApiGet<MosChatGoogleWorkspacePreviewResponse>(
        '/chat/google-workspace/preview',
        query,
        params.refresh ? 0 : 15000,
        options
      );
    },

    listGoogleDriveAccounts: async (): Promise<ListMosChatGoogleDriveAccountsResponse> => {
      const res = await api.get('/chat/apps/google-drive/accounts');
      return res.data;
    },

    startGoogleDriveOAuth: async (
      payload?: StartMosChatGoogleDriveOAuthRequest
    ): Promise<StartMosChatGoogleDriveOAuthResponse> => {
      const res = await api.post('/chat/apps/google-drive/oauth/start', payload || {});
      return res.data;
    },

    disconnectGoogleDriveAccount: async (accountId: number): Promise<{ success: boolean }> => {
      const res = await api.delete(`/chat/apps/google-drive/accounts/${encodeURIComponent(String(accountId))}`);
      invalidateApiGetCache(['/chat/apps/google-drive/accounts']);
      return res.data;
    },

    syncGoogleDriveNow: async (payload?: SyncMosChatGoogleDriveRequest): Promise<SyncMosChatGoogleDriveResponse> => {
      const res = await api.post('/chat/apps/google-drive/sync', payload || {});
      invalidateApiGetCache(['/chat/bootstrap']);
      return res.data;
    },

    submitGoogleDriveAccessDecision: async (
      eventId: number,
      payload: SubmitMosChatGoogleDriveAccessDecisionRequest
    ): Promise<MosChatGoogleDriveEventActionResponse> => {
      const res = await api.post(
        `/chat/apps/google-drive/events/${encodeURIComponent(String(eventId))}/access-decision`,
        payload
      );
      invalidateApiGetCache(['/chat/bootstrap']);
      return res.data;
    },

    submitGoogleDriveCommentReply: async (
      eventId: number,
      payload: SubmitMosChatGoogleDriveCommentReplyRequest
    ): Promise<MosChatGoogleDriveEventActionResponse> => {
      const res = await api.post(
        `/chat/apps/google-drive/events/${encodeURIComponent(String(eventId))}/comment-reply`,
        payload
      );
      invalidateApiGetCache(['/chat/bootstrap']);
      return res.data;
    },
  },
};
