import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { canCreateCalendarEvents, type SafeAny } from '@mos-lab/shared';
import { calendarRoutes } from './calendar.routes.js';
import { checkCalendarConflictsAndAvailability } from './calendar-availability.service.js';
import { maskPrivateEventForDelegateIfNeeded } from './calendar-permissions.service.js';
import { respondToCalendarProposal, updateAttendeeRsvpForUser } from './calendar-approval.service.js';
import { createCalendarEventForAdmin } from './calendar-mutations.service.js';
import { invalidateStaffDirectoryCache } from '../chat/chat-staff-directory.service.js';

function createMockEventRow(overrides: Partial<SafeAny> = {}): SafeAny {
  return {
    id: 'cal-sec-1',
    title: 'Họp đối tác chiến lược',
    description: 'Trao đổi hợp tác Q1',
    startAt: new Date('2026-12-12T02:00:00.000Z'),
    endAt: new Date('2026-12-12T03:00:00.000Z'),
    allDay: false,
    timezone: 'Asia/Ho_Chi_Minh',
    color: 'amber',
    category: 'MEETING',
    locationType: 'ONLINE_LINK',
    locationLabel: 'Google Meet',
    meetingUrl: 'https://meet.google.com/abc-defg-hij',
    conversationId: null,
    conversationName: null,
    sourceMessageId: null,
    chatMessageId: null,
    isPrivate: false,
    status: 'CONFIRMED',
    recurrenceFreq: 'NONE',
    recurrenceInterval: 1,
    recurrenceByDay: null,
    recurrenceUntil: null,
    recurrenceParentId: null,
    recurrenceExceptionDate: null,
    reminderMinutesJson: [30, 10],
    sendEmailInvite: false,
    sequence: 0,
    creatorStaffId: 1,
    creatorName: 'Danny Do',
    onBehalfOfStaffId: null,
    onBehalfOfName: null,
    approvalStatus: 'NONE',
    approvalNote: null,
    approvedAt: null,
    secretaryDmConvId: null,
    secretaryDmMsgId: null,
    externalGuestsJson: [],
    createdAt: new Date('2026-12-10T01:00:00.000Z'),
    updatedAt: new Date('2026-12-10T01:00:00.000Z'),
    attendees: [
      {
        staffId: 1,
        staffName: 'Danny Do',
        staffRole: 'super_admin',
        staffAvatar: null,
        staffEmail: 'danhdo@gmail.com',
        rsvpStatus: 'ACCEPTED',
        rsvpNote: null,
        respondedAt: new Date('2026-12-10T01:00:00.000Z'),
        isOrganizer: true,
        attendeeRole: 'HOST',
      },
    ],
    ...overrides,
  };
}

describe('Calendar RBAC + Executive Secretary Workflow', () => {
  it('allows CVL aliases, teachers, managers and admins to create events by role', () => {
    const creators = [
      'cvl',
      ' CVL ',
      'cv_plus',
      'CV 1L',
      'teacher',
      'ht',
      'manager',
      'fm',
      'cho',
      'boss',
      'admin',
      'super_admin',
    ];
    for (const allowed of creators) {
      assert.equal(canCreateCalendarEvents(allowed), true, `Expected ${allowed} to be allowed`);
    }
    for (const denied of ['cv', 'cvll', 'cv_plus_plus', 'lt', 'technician', 'cc', 'telesales', 'booker', 'cs']) {
      assert.equal(canCreateCalendarEvents(denied), false, `Expected ${denied} to be denied`);
    }
  });

  it('masks private events of Executive for Secretary unless canViewPrivateDetails is enabled', () => {
    const privateEvent: SafeAny = {
      id: 'cal-priv-1',
      title: 'Khám sức khỏe cá nhân',
      description: 'Bệnh viện Quốc tế',
      startAt: '2026-12-12T02:00:00.000Z',
      endAt: '2026-12-12T03:00:00.000Z',
      allDay: false,
      timezone: 'Asia/Ho_Chi_Minh',
      color: 'rose',
      category: 'PERSONAL',
      locationType: 'PHYSICAL_LOCATION',
      locationLabel: 'Quận 1',
      meetingUrl: 'https://maps.google.com/?q=Q1',
      conversationId: null,
      conversationName: null,
      sourceMessageId: null,
      chatMessageId: null,
      isPrivate: true,
      status: 'CONFIRMED',
      recurrenceFreq: 'NONE',
      recurrenceInterval: 1,
      reminderMinutes: [30],
      sendEmailInvite: false,
      sequence: 0,
      creatorStaffId: 1,
      creatorName: 'Danny Do',
      createdAt: '2026-12-10T01:00:00.000Z',
      updatedAt: '2026-12-10T01:00:00.000Z',
      attendees: [
        { staffId: 1, staffName: 'Danny Do', staffRole: 'super_admin', rsvpStatus: 'ACCEPTED', isOrganizer: true },
      ],
      externalGuests: [{ name: 'Bác sĩ A', email: 'bs@clinic.vn' }],
      rsvpSummary: { total: 1, accepted: 1, maybe: 0, declined: 0, pending: 0 },
    };

    const masked = maskPrivateEventForDelegateIfNeeded(privateEvent, 65, { canViewPrivateDetails: false });
    assert.equal(masked.isPrivateMaskedForDelegate, true);
    assert.equal(masked.title, '🔒 Bận (Lịch riêng tư)');
    assert.equal(masked.description, null);
    assert.equal(masked.locationLabel, null);
    assert.equal(masked.attendees.length, 0);
    assert.equal(masked.externalGuests?.length, 0);
    assert.equal(masked.canEdit, false);

    const allowed = maskPrivateEventForDelegateIfNeeded(privateEvent, 65, { canViewPrivateDetails: true });
    assert.equal(allowed.title, 'Khám sức khỏe cá nhân');
    assert.equal(allowed.isPrivateMaskedForDelegate, undefined);
  });

  it('allows Teacher to create & edit own event, blocks editing another staff event (403), and masks cross-staff conflict titles', async () => {
    invalidateStaffDirectoryCache();
    const teacherOwnedRow = createMockEventRow({
      id: 'cal-teacher-1',
      title: 'Lớp Học Nối Mi K12',
      creatorStaffId: 34,
      creatorName: 'Giang Trần',
      attendees: [
        {
          staffId: 34,
          staffName: 'Giang Trần',
          staffRole: 'teacher',
          rsvpStatus: 'ACCEPTED',
          isOrganizer: true,
          attendeeRole: 'HOST',
        },
      ],
    });
    const otherAdminRow = createMockEventRow({
      id: 'cal-admin-1',
      title: 'Họp Ban Giám Đốc',
      creatorStaffId: 1,
      creatorName: 'Danny Do',
      attendees: [
        {
          staffId: 1,
          staffName: 'Danny Do',
          staffRole: 'super_admin',
          rsvpStatus: 'ACCEPTED',
          isOrganizer: true,
          attendeeRole: 'HOST',
        },
        {
          staffId: 47,
          staffName: 'Phương Giao',
          staffRole: 'manager',
          rsvpStatus: 'ACCEPTED',
          isOrganizer: false,
          attendeeRole: 'INVITED',
        },
      ],
    });

    const app = Fastify();
    app.decorate('prisma', {
      crm: {
        crmCalendarEvent: {
          findUnique: async ({ where }: SafeAny) => (where.id === 'cal-teacher-1' ? teacherOwnedRow : otherAdminRow),
          findMany: async () => [otherAdminRow],
          create: async ({ data }: SafeAny) => ({ ...teacherOwnedRow, ...data, attendees: teacherOwnedRow.attendees }),
          update: async ({ data }: SafeAny) => ({ ...teacherOwnedRow, ...data, attendees: teacherOwnedRow.attendees }),
        },
        crmCalendarDelegation: {
          findFirst: async () => null,
          findMany: async () => [],
        },
        crmStaff: {
          findUnique: async () => ({ id: 34, displayName: 'Giang Trần', username: 'giang.tran', role: 'teacher' }),
          findMany: async () => [
            {
              id: 34,
              displayName: 'Giang Trần',
              username: 'giang.tran',
              role: 'teacher',
              avatarUrl: null,
              email: null,
            },
            { id: 47, displayName: 'Phương Giao', username: 'giao', role: 'manager', avatarUrl: null, email: null },
          ],
        },
        crmTeamMember: { findMany: async () => [] },
        crmConfig: { findUnique: async () => null, upsert: async () => ({}) },
        crmChatConversation: { count: async () => 0, findMany: async () => [], upsert: async () => ({}) },
        crmChatMessage: { upsert: async () => ({}) },
      },
    } as SafeAny);

    app.addHook('onRequest', async (req) => {
      (req as SafeAny).jwtVerify = async () => {
        req.user = { id: 34, username: 'giang.tran', displayName: 'Giang Trần', role: 'teacher' as SafeAny };
      };
    });
    await app.register(calendarRoutes, { prefix: '/api' });

    const createRes = await app.inject({
      method: 'POST',
      url: '/api/calendar/events',
      payload: {
        title: 'Lớp Học Nối Mi K12',
        startAt: '2026-12-12T02:00:00.000Z',
        endAt: '2026-12-12T03:00:00.000Z',
        attendeeStaffIds: [34],
      },
    });
    assert.equal(createRes.statusCode, 201);

    const editOwnRes = await app.inject({
      method: 'PATCH',
      url: '/api/calendar/events/cal-teacher-1',
      payload: { title: 'Lớp Học Nối Mi K12 (Cập nhật)' },
    });
    assert.equal(editOwnRes.statusCode, 200);

    const editOtherRes = await app.inject({
      method: 'PATCH',
      url: '/api/calendar/events/cal-admin-1',
      payload: { title: 'Hacked' },
    });
    assert.equal(editOtherRes.statusCode, 403);

    const conflictCheck = await checkCalendarConflictsAndAvailability(
      app as SafeAny,
      {
        startAt: '2026-12-12T02:00:00.000Z',
        endAt: '2026-12-12T03:00:00.000Z',
        attendeeStaffIds: [47],
      },
      { id: 34, role: 'teacher' as SafeAny }
    );
    assert.equal(conflictCheck.conflicts.length, 1);
    assert.equal(conflictCheck.conflicts[0].isPrivateMasked, true);
    assert.equal(conflictCheck.conflicts[0].conflictingTitle, 'Bận (đã có lịch khác)');
    assert.equal(conflictCheck.conflicts[0].conflictingEventId, '');

    await app.close();
  });

  it('supports Vy (Secretary) proposing & direct-booking for Danny, Danny approving/rejecting, and delegated RSVP', async () => {
    invalidateStaffDirectoryCache();
    let storedEvent = createMockEventRow({
      id: 'cal-prop-1',
      title: 'Gặp đối tác Nhật Bản',
      creatorStaffId: 65,
      creatorName: 'Đào Trần Vũ Vy',
      onBehalfOfStaffId: 1,
      onBehalfOfName: 'Danny Do',
      status: 'PROPOSED',
      approvalStatus: 'PENDING',
      attendees: [
        {
          staffId: 1,
          staffName: 'Danny Do',
          staffRole: 'super_admin',
          rsvpStatus: 'PENDING',
          isOrganizer: true,
          attendeeRole: 'HOST',
        },
      ],
    });
    let rsvpUpdatedTo: string | null = null;

    const fakeFastify = {
      log: { warn: () => {}, error: () => {} },
      prisma: {
        crm: {
          crmCalendarDelegation: {
            findFirst: async ({ where }: SafeAny) =>
              where.secretaryStaffId === 65 && where.executiveStaffId === 1
                ? {
                    id: 1,
                    executiveStaffId: 1,
                    secretaryStaffId: 65,
                    canDirectBook: true,
                    canPropose: true,
                    canEditEvents: true,
                    canRsvp: true,
                    canViewPrivateDetails: false,
                    isActive: true,
                  }
                : null,
            findMany: async () => [],
          },
          crmCalendarEvent: {
            create: async ({ data }: SafeAny) => {
              storedEvent = {
                ...storedEvent,
                ...data,
                attendees: data.attendees?.create || storedEvent.attendees,
              };
              return storedEvent;
            },
            findUnique: async () => storedEvent,
            update: async ({ data }: SafeAny) => {
              storedEvent = { ...storedEvent, ...data };
              return storedEvent;
            },
          },
          crmCalendarAttendee: {
            updateMany: async ({ data }: SafeAny) => {
              storedEvent.attendees = storedEvent.attendees.map((a: SafeAny) => ({ ...a, ...data }));
            },
            update: async ({ data }: SafeAny) => {
              rsvpUpdatedTo = data.rsvpStatus;
              storedEvent.attendees = storedEvent.attendees.map((a: SafeAny) =>
                a.staffId === 1 ? { ...a, ...data } : a
              );
            },
          },
          crmStaff: {
            findUnique: async ({ where }: SafeAny) => {
              if (where.id === 1)
                return { id: 1, displayName: 'Danny Do', username: 'danhdo@gmail.com', role: 'super_admin' };
              return { id: 65, displayName: 'Đào Trần Vũ Vy', username: 'vy.dao@wingslashes.com', role: 'manager' };
            },
            findMany: async () => [
              {
                id: 1,
                displayName: 'Danny Do',
                username: 'danhdo@gmail.com',
                role: 'super_admin',
                avatarUrl: null,
                email: 'danhdo@gmail.com',
              },
              {
                id: 65,
                displayName: 'Đào Trần Vũ Vy',
                username: 'vy.dao@wingslashes.com',
                role: 'manager',
                avatarUrl: null,
                email: null,
              },
            ],
          },
          crmTeamMember: { findMany: async () => [] },
          crmConfig: { findUnique: async () => null, upsert: async () => ({}) },
          crmChatConversation: { count: async () => 0, findMany: async () => [], upsert: async () => ({}) },
          crmChatMessage: { upsert: async () => ({}) },
        },
      },
    } as SafeAny;

    const vyUser = {
      id: 65,
      username: 'vy.dao@wingslashes.com',
      displayName: 'Đào Trần Vũ Vy',
      role: 'manager' as SafeAny,
    };
    const dannyUser = { id: 1, username: 'danhdo@gmail.com', displayName: 'Danny Do', role: 'super_admin' as SafeAny };

    // 1. Vy creates a proposal for Danny
    const proposedDto = await createCalendarEventForAdmin(fakeFastify, vyUser, {
      title: 'Gặp đối tác Nhật Bản',
      startAt: '2026-12-12T02:00:00.000Z',
      endAt: '2026-12-12T03:00:00.000Z',
      attendeeStaffIds: [],
      onBehalfOfStaffId: 1,
      proposeForApproval: true,
      externalGuests: [{ name: 'Kenji Sato', email: 'kenji@partner.jp' }],
    });
    assert.equal(proposedDto.status, 'PROPOSED');
    assert.equal(proposedDto.approvalStatus, 'PENDING');
    assert.equal(proposedDto.onBehalfOfStaffId, 1);
    assert.equal(proposedDto.externalGuests?.[0]?.email, 'kenji@partner.jp');

    // 2. Non-executive (Vy) cannot approve on Danny's behalf
    await assert.rejects(
      () => respondToCalendarProposal(fakeFastify, vyUser, proposedDto.id, { decision: 'APPROVE' }),
      /Chỉ người được ủy quyền/
    );

    // 3. Danny approves the proposal
    const approvedDto = await respondToCalendarProposal(fakeFastify, dannyUser, proposedDto.id, {
      decision: 'APPROVE',
      note: 'OK em chốt nhé',
    });
    assert.equal(approvedDto.status, 'CONFIRMED');
    assert.equal(approvedDto.approvalStatus, 'APPROVED');
    assert.equal(approvedDto.approvalNote, 'OK em chốt nhé');
    assert.equal(approvedDto.attendees[0].rsvpStatus, 'ACCEPTED');

    // 4. Vy RSVPs on behalf of Danny
    await updateAttendeeRsvpForUser(fakeFastify, vyUser, proposedDto.id, 'MAYBE', 'Sếp có thể trễ 10p', 1);
    assert.equal(rsvpUpdatedTo, 'MAYBE');

    // 5. Danny rejects a proposal with reschedule note
    const rejectedDto = await respondToCalendarProposal(fakeFastify, dannyUser, proposedDto.id, {
      decision: 'REJECT',
      note: 'Dời sang 15h giúp anh',
    });
    assert.equal(rejectedDto.status, 'CANCELLED');
    assert.equal(rejectedDto.approvalStatus, 'REJECTED');
    assert.equal(rejectedDto.approvalNote, 'Dời sang 15h giúp anh');
  });
});
