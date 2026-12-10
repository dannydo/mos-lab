export type MosCalendarRsvpStatus = 'PENDING' | 'ACCEPTED' | 'MAYBE' | 'DECLINED';

export type MosCalendarRecurrenceFreq = 'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY';

export type MosCalendarLocationType = 'NONE' | 'MOS_VOICE_CALL' | 'ONLINE_LINK' | 'PHYSICAL_LOCATION' | 'BRANCH';

export type MosCalendarCategory = 'MEETING' | 'CVL_SESSION' | 'TRAINING' | 'OPERATION' | 'PERSONAL';

export type MosCalendarColor = 'amber' | 'blue' | 'emerald' | 'violet' | 'rose' | 'slate';

export type MosCalendarEditScope = 'SINGLE' | 'FUTURE' | 'ALL';

export type MosCalendarEventStatus = 'CONFIRMED' | 'PROPOSED' | 'CANCELLED';

export type MosCalendarApprovalStatus = 'NONE' | 'PENDING' | 'APPROVED' | 'REJECTED';

export interface MosCalendarExternalGuestDto {
  name: string;
  email?: string | null;
  phone?: string | null;
  organization?: string | null;
}

export interface MosCalendarDelegationDto {
  id: number;
  executiveStaffId: number;
  executiveName: string;
  executiveAvatar?: string | null;
  secretaryStaffId: number;
  secretaryName: string;
  secretaryRole?: string | null;
  secretaryAvatar?: string | null;
  canDirectBook: boolean;
  canPropose: boolean;
  canEditEvents: boolean;
  canRsvp: boolean;
  canViewPrivateDetails: boolean;
  isActive: boolean;
  updatedAt: string;
}

export interface UpsertMosCalendarDelegationRequest {
  executiveStaffId: number;
  secretaryStaffId: number;
  canDirectBook?: boolean;
  canPropose?: boolean;
  canEditEvents?: boolean;
  canRsvp?: boolean;
  canViewPrivateDetails?: boolean;
  isActive?: boolean;
}

export interface MosCalendarDelegationsResponse {
  success: boolean;
  myExecutives: MosCalendarDelegationDto[];
  mySecretaries: MosCalendarDelegationDto[];
  allDelegations?: MosCalendarDelegationDto[];
}

export type MosCalendarAttendeeRole = 'HOST' | 'INVITED' | 'AUDIENCE';

export interface MosCalendarAttendeeDto {
  staffId: number;
  staffName: string;
  staffRole: string;
  staffAvatar?: string | null;
  staffEmail?: string | null;
  rsvpStatus: MosCalendarRsvpStatus;
  rsvpNote?: string | null;
  respondedAt?: string | null;
  isOrganizer: boolean;
  attendeeRole?: MosCalendarAttendeeRole;
}

export interface MosCalendarRsvpSummary {
  total: number;
  accepted: number;
  maybe: number;
  declined: number;
  pending: number;
}

export interface MosCalendarEventDto {
  id: string;
  title: string;
  description?: string | null;
  startAt: string;
  endAt: string;
  allDay: boolean;
  timezone: string;
  color: MosCalendarColor;
  category: MosCalendarCategory;
  locationType: MosCalendarLocationType;
  locationLabel?: string | null;
  meetingUrl?: string | null;
  conversationId?: string | null;
  conversationName?: string | null;
  sourceMessageId?: string | null;
  chatMessageId?: string | null;
  isPrivate: boolean;
  status: MosCalendarEventStatus;
  recurrenceFreq: MosCalendarRecurrenceFreq;
  recurrenceInterval: number;
  recurrenceByDay?: string | null;
  recurrenceUntil?: string | null;
  recurrenceParentId?: string | null;
  recurrenceExceptionDate?: string | null;
  reminderMinutes: number[];
  sendEmailInvite: boolean;
  sequence: number;
  creatorStaffId: number;
  creatorName: string;
  onBehalfOfStaffId?: number | null;
  onBehalfOfName?: string | null;
  approvalStatus?: MosCalendarApprovalStatus;
  approvalNote?: string | null;
  approvedAt?: string | null;
  secretaryDmConvId?: string | null;
  secretaryDmMsgId?: string | null;
  externalGuests?: MosCalendarExternalGuestDto[];
  isPrivateMaskedForDelegate?: boolean;
  canEdit?: boolean;
  createdAt: string;
  updatedAt: string;
  attendees: MosCalendarAttendeeDto[];
  rsvpSummary: MosCalendarRsvpSummary;
}

export interface MosCalendarOccurrenceDto extends MosCalendarEventDto {
  occurrenceKey: string;
  occurrenceDate: string; // YYYY-MM-DD in Asia/Ho_Chi_Minh
  isRecurringInstance: boolean;
  seriesMasterId: string;
}

export interface MosCalendarEventCardSummary {
  eventId: string;
  title: string;
  description?: string | null;
  startAt: string;
  endAt: string;
  allDay: boolean;
  timezone: string;
  color: MosCalendarColor;
  category: MosCalendarCategory;
  locationType: MosCalendarLocationType;
  locationLabel?: string | null;
  meetingUrl?: string | null;
  conversationId?: string | null;
  conversationName?: string | null;
  sourceMessageId?: string | null;
  isPrivate: boolean;
  status: MosCalendarEventStatus;
  recurrenceFreq: MosCalendarRecurrenceFreq;
  recurrenceInterval: number;
  recurrenceByDay?: string | null;
  creatorStaffId: number;
  creatorName: string;
  onBehalfOfStaffId?: number | null;
  onBehalfOfName?: string | null;
  approvalStatus?: MosCalendarApprovalStatus;
  approvalNote?: string | null;
  externalGuests?: MosCalendarExternalGuestDto[];
  attendees: MosCalendarAttendeeDto[];
  rsvpSummary: MosCalendarRsvpSummary;
}

export interface CreateMosCalendarEventRequest {
  title: string;
  description?: string | null;
  startAt: string;
  endAt: string;
  allDay?: boolean;
  timezone?: string;
  color?: MosCalendarColor;
  category?: MosCalendarCategory;
  locationType?: MosCalendarLocationType;
  locationLabel?: string | null;
  meetingUrl?: string | null;
  conversationId?: string | null;
  conversationName?: string | null;
  sourceMessageId?: string | null;
  isPrivate?: boolean;
  recurrenceFreq?: MosCalendarRecurrenceFreq;
  recurrenceInterval?: number;
  recurrenceByDay?: string | null;
  recurrenceUntil?: string | null;
  reminderMinutes?: number[];
  sendEmailInvite?: boolean;
  attendeeStaffIds: number[];
  hostStaffIds?: number[];
  audienceStaffIds?: number[];
  onBehalfOfStaffId?: number | null;
  proposeForApproval?: boolean;
  externalGuests?: MosCalendarExternalGuestDto[];
}

export interface UpdateMosCalendarEventRequest extends Partial<CreateMosCalendarEventRequest> {
  editScope?: MosCalendarEditScope;
  occurrenceDate?: string;
}

export interface CancelMosCalendarEventRequest {
  editScope?: MosCalendarEditScope;
  occurrenceDate?: string;
  reason?: string | null;
}

export interface UpdateMosCalendarRsvpRequest {
  rsvpStatus: MosCalendarRsvpStatus;
  rsvpNote?: string | null;
  onBehalfOfStaffId?: number | null;
}

export interface ApproveMosCalendarEventRequest {
  decision: 'APPROVE' | 'REJECT';
  note?: string | null;
}

export interface ParseMosCalendarMessageRequest {
  conversationId: string;
  messageId?: string | null;
  text: string;
  senderStaffId?: number | null;
  senderName?: string | null;
  referenceDateIso?: string | null;
}

export interface ParseMosCalendarMessageResponse {
  success: boolean;
  title: string;
  startAt: string;
  endAt: string;
  allDay: boolean;
  suggestedAttendeeStaffIds: number[];
  matchedLabels: string[];
  unmatchedMentions: string[];
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  usedAi: boolean;
}

export interface CheckMosCalendarConflictsRequest {
  startAt: string;
  endAt: string;
  allDay?: boolean;
  attendeeStaffIds: number[];
  hostStaffIds?: number[];
  excludeEventId?: string | null;
}

export interface MosCalendarConflictItem {
  staffId: number;
  staffName: string;
  conflictingEventId: string;
  conflictingTitle: string;
  startAt: string;
  endAt: string;
  isPrivateMasked?: boolean;
}

export interface MosCalendarBusyBlock {
  startAt: string;
  endAt: string;
  title: string;
  conflictingEventId: string;
  isPrivateMasked?: boolean;
  isConflicting?: boolean;
}

export interface MosCalendarAttendeeAvailability {
  staffId: number;
  staffName: string;
  status: 'FREE' | 'BUSY';
  conflictingCount: number;
  busyBlocks: MosCalendarBusyBlock[];
}

export interface MosCalendarSuggestedSlot {
  startAt: string;
  endAt: string;
  label: string;
  isSameDay: boolean;
}

export interface CheckMosCalendarConflictsResponse {
  success: boolean;
  conflicts: MosCalendarConflictItem[];
  attendeeAvailability?: MosCalendarAttendeeAvailability[];
  suggestedSlots?: MosCalendarSuggestedSlot[];
}

export type MosCalendarTaskSource = 'CHAT_TASK' | 'MOS_MISSION';

export interface MosCalendarTaskOverlayItem {
  id: string;
  title: string;
  source?: MosCalendarTaskSource;
  conversationId: string;
  conversationName: string;
  sourceMessageId?: string | null;
  missionId?: number | null;
  missionStatus?: string | null;
  assigneeId?: number | string | null;
  assigneeName: string;
  dueAt: string | null;
  hasSpecificTime?: boolean;
  priority: string;
  done: boolean;
}

export interface MosCalendarListResponse {
  success: boolean;
  occurrences: MosCalendarOccurrenceDto[];
  tasks: MosCalendarTaskOverlayItem[];
  unscheduledTasks?: MosCalendarTaskOverlayItem[];
  isAdminView: boolean;
  canCreateEvents?: boolean;
  pendingApprovalCount?: number;
  targetStaffId?: number | null;
}

export interface MosCalendarMutationResponse {
  success: boolean;
  event: MosCalendarEventDto;
  message?: string;
}

export interface MosCalendarReminderAlertPayload {
  eventId: string;
  occurrenceDate: string;
  minutesBefore: number;
  title: string;
  startAt: string;
  endAt: string;
  locationType: MosCalendarLocationType;
  locationLabel?: string | null;
  meetingUrl?: string | null;
  conversationId?: string | null;
  conversationName?: string | null;
  creatorName: string;
}

export interface MosCalendarSavedLocation {
  id: string;
  label: string;
  mapUrl?: string | null;
  note?: string | null;
  useCount: number;
  lastUsedAt: string;
  createdAt: string;
}

export interface MosCalendarSavedLocationsResponse {
  success: boolean;
  locations: MosCalendarSavedLocation[];
}

export interface SaveMosCalendarLocationRequest {
  label: string;
  mapUrl?: string | null;
  note?: string | null;
}

export interface SaveMosCalendarLocationResponse {
  success: boolean;
  location: MosCalendarSavedLocation;
  locations: MosCalendarSavedLocation[];
}
