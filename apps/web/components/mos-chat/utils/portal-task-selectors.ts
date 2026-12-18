import dayjs from 'dayjs';
import type {
  MosChatConversation,
  MosChatStaffMember,
  MosChatTaskChecklistItem,
  MosChatTaskItem,
  SafeAny,
} from '@mos-lab/shared';

export interface PortalSubtaskEntry {
  task: MosChatTaskItem;
  item: MosChatTaskChecklistItem;
  effectiveAssigneeId: number | string | null;
  effectiveAssigneeName: string | null;
  effectiveAssigneeAvatar: string | null;
  isAssignedToMe: boolean;
  isOverdue: boolean;
}

export function computeUniqueTasks(tasks: MosChatTaskItem[]): MosChatTaskItem[] {
  const out: MosChatTaskItem[] = [];
  const byId = new Map<string, MosChatTaskItem>();
  const byMsgKey = new Map<string, MosChatTaskItem>();
  const byTitleKey = new Map<string, MosChatTaskItem>();
  const byMissionKey = new Map<string, MosChatTaskItem>();

  for (const raw of tasks) {
    if (!raw || !raw.id || !String(raw.title || '').trim()) continue;
    if (String(raw.id).startsWith('task-seed-')) continue;
    const missionIdNum = raw.missionId && Number(raw.missionId) > 0 ? Number(raw.missionId) : 0;
    if (
      !missionIdNum &&
      (String(raw.assigneeName || '').includes('Hà My') || String(raw.sourceAuthorName || '').includes('Hà My'))
    ) {
      continue;
    }

    const convId = String(raw.conversationId || '').trim();
    const msgId = raw.sourceMessageId ? String(raw.sourceMessageId).trim() : '';
    const normTitle = String(raw.title || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');

    const msgKey = convId && msgId ? `${convId}::msg::${msgId}` : '';
    const titleKey = convId && normTitle ? `${convId}::title::${normTitle}` : '';
    const mKey = missionIdNum > 0 ? `mission::${missionIdNum}` : '';

    const existing =
      byId.get(raw.id) ||
      (msgKey ? byMsgKey.get(msgKey) : undefined) ||
      (mKey ? byMissionKey.get(mKey) : undefined) ||
      (titleKey ? byTitleKey.get(titleKey) : undefined);

    if (existing) {
      if (!existing.missionId && missionIdNum > 0) {
        existing.missionId = missionIdNum;
        existing.missionKey = raw.missionKey || existing.missionKey;
        existing.mission = raw.mission || existing.mission;
        if (mKey) byMissionKey.set(mKey, existing);
      } else if (!existing.mission && raw.mission) {
        existing.mission = raw.mission;
      }
      if (!existing.sourceMessageId && msgId) {
        existing.sourceMessageId = msgId;
        if (msgKey) byMsgKey.set(msgKey, existing);
      }
      if (
        String(existing.assigneeName || '').includes('Hà My') &&
        raw.assigneeName &&
        !String(raw.assigneeName).includes('Hà My')
      ) {
        existing.assigneeName = raw.assigneeName;
        existing.assigneeId = raw.assigneeId ?? existing.assigneeId;
      }
      if (raw.archived !== undefined) {
        existing.archived = raw.archived;
        existing.archivedAt = raw.archivedAt ?? existing.archivedAt;
      }
      continue;
    }

    const cloned: MosChatTaskItem = { ...raw };
    if (String(cloned.assigneeName || '').includes('Hà My')) {
      cloned.assigneeName = cloned.creatorName || 'Chưa phân công';
      cloned.assigneeId = undefined;
    }
    out.push(cloned);
    byId.set(cloned.id, cloned);
    if (msgKey) byMsgKey.set(msgKey, cloned);
    if (titleKey) byTitleKey.set(titleKey, cloned);
    if (mKey) byMissionKey.set(mKey, cloned);
  }
  return out;
}

export function matchesAssigneeIdentity(
  assigneeId: number | string | null | undefined,
  assigneeName: string | null | undefined,
  currentUser: SafeAny,
  currentUserStaffMember?: MosChatStaffMember
): boolean {
  const myId = currentUser?.id != null ? String(currentUser.id).trim() : null;
  const myStaffId = currentUserStaffMember?.id != null ? String(currentUserStaffMember.id).trim() : null;

  if (assigneeId != null && String(assigneeId).trim() !== '') {
    const aid = String(assigneeId).trim();
    if ((myId && aid === myId) || (myStaffId && aid === myStaffId)) return true;
  }

  const aName = (assigneeName || '').trim().toLowerCase();
  if (aName) {
    const candidateNames = [
      currentUser?.displayName,
      currentUser?.fullName,
      currentUser?.name,
      currentUserStaffMember?.displayName,
    ]
      .map((val) => (typeof val === 'string' ? val.trim().toLowerCase() : ''))
      .filter(Boolean);

    for (const cand of candidateNames) {
      if (aName === cand || aName.includes(cand) || cand.includes(aName)) return true;
    }

    const myUsername = (currentUser?.username || '').trim().toLowerCase();
    if (myUsername && (aName === myUsername || aName.includes(myUsername))) return true;
  }
  return false;
}

export function isTaskAssignedToUser(
  t: MosChatTaskItem,
  currentUser: SafeAny,
  currentUserStaffMember?: MosChatStaffMember
): boolean {
  if (!t) return false;
  return matchesAssigneeIdentity(t.assigneeId, t.assigneeName, currentUser, currentUserStaffMember);
}

export function resolveSubtaskEffectiveAssignee(
  item: MosChatTaskChecklistItem,
  task: MosChatTaskItem
): {
  effectiveAssigneeId: number | string | null;
  effectiveAssigneeName: string | null;
  effectiveAssigneeAvatar: string | null;
} {
  const hasExplicitId = item.assigneeId != null && String(item.assigneeId).trim() !== '';
  const hasExplicitName = Boolean(item.assigneeName && item.assigneeName.trim());
  const hasExplicitAssignee = hasExplicitId || hasExplicitName;

  if (!hasExplicitAssignee) {
    return {
      effectiveAssigneeId: task.assigneeId ?? null,
      effectiveAssigneeName: task.assigneeName?.trim() || null,
      effectiveAssigneeAvatar: item.assigneeAvatar || null,
    };
  }

  const effectiveAssigneeId = hasExplicitId ? (item.assigneeId ?? null) : null;
  const matchesParentId =
    hasExplicitId && task.assigneeId != null && String(item.assigneeId).trim() === String(task.assigneeId).trim();
  const effectiveAssigneeName = hasExplicitName
    ? item.assigneeName!.trim()
    : matchesParentId
      ? task.assigneeName?.trim() || null
      : null;

  return {
    effectiveAssigneeId,
    effectiveAssigneeName,
    effectiveAssigneeAvatar: item.assigneeAvatar || null,
  };
}

export function isSubtaskAssignedToUser(
  item: MosChatTaskChecklistItem,
  task: MosChatTaskItem,
  currentUser: SafeAny,
  currentUserStaffMember?: MosChatStaffMember
): boolean {
  if (!item || !task) return false;
  const { effectiveAssigneeId, effectiveAssigneeName } = resolveSubtaskEffectiveAssignee(item, task);
  return matchesAssigneeIdentity(effectiveAssigneeId, effectiveAssigneeName, currentUser, currentUserStaffMember);
}

export function computeTaskCounts(
  uniqueTasks: MosChatTaskItem[],
  isMyTaskFn: (t: MosChatTaskItem) => boolean,
  activeConversation?: MosChatConversation,
  currentUser?: SafeAny,
  currentUserStaffMember?: MosChatStaffMember
) {
  let active = 0;
  let done = 0;
  let archived = 0;
  let overdue = 0;
  let mine = 0;
  let mineSubtasks = 0;
  let space = 0;
  const now = dayjs();
  for (const t of uniqueTasks) {
    if (t.archived) {
      archived++;
    } else if (t.done) {
      done++;
    } else {
      active++;
      if (t.deadline && dayjs(t.deadline).isBefore(now)) {
        overdue++;
      }
    }
    if (!t.done && !t.archived && isMyTaskFn(t)) {
      mine++;
    }
    if (activeConversation && t.conversationId === activeConversation.id && !t.done && !t.archived) {
      space++;
    }
    if (!t.done && !t.archived && Array.isArray(t.checklist) && t.checklist.length > 0 && currentUser) {
      for (const item of t.checklist) {
        if (!item.done && isSubtaskAssignedToUser(item, t, currentUser, currentUserStaffMember)) {
          mineSubtasks++;
        }
      }
    }
  }
  return { active, done, archived, overdue, mine, mineSubtasks, space, total: uniqueTasks.length };
}

function matchesSubtaskSearchQuery(
  entry: PortalSubtaskEntry,
  query: string
): boolean {
  if (!query) return true;
  const { task, item, effectiveAssigneeName } = entry;
  const subtaskTitle = (item.title || '').toLowerCase();
  const assigneeName = (effectiveAssigneeName || '').toLowerCase();
  const createdBy = (item.createdBy || '').toLowerCase();
  const parentTitle = (task.title || '').toLowerCase();
  const taskCode = (task.id || '').toLowerCase();
  const convName = (task.conversationName || '').toLowerCase();
  return (
    subtaskTitle.includes(query) ||
    assigneeName.includes(query) ||
    createdBy.includes(query) ||
    parentTitle.includes(query) ||
    taskCode.includes(query) ||
    convName.includes(query)
  );
}

function sortSubtaskEntries(
  entries: PortalSubtaskEntry[],
  activeConversationId?: string | null,
  prioritizeCurrentSpace = false
): PortalSubtaskEntry[] {
  return [...entries].sort((a, b) => {
    if (prioritizeCurrentSpace && activeConversationId) {
      const aInSpace = a.task.conversationId === activeConversationId ? 1 : 0;
      const bInSpace = b.task.conversationId === activeConversationId ? 1 : 0;
      if (aInSpace !== bInSpace) return bInSpace - aInSpace;
    }

    if (a.item.done !== b.item.done) return a.item.done ? 1 : -1;
    if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;

    const aHasDeadline = Boolean(a.item.deadline);
    const bHasDeadline = Boolean(b.item.deadline);
    if (aHasDeadline !== bHasDeadline) return aHasDeadline ? -1 : 1;
    if (aHasDeadline && bHasDeadline) {
      const diff = new Date(a.item.deadline!).getTime() - new Date(b.item.deadline!).getTime();
      if (diff !== 0) return diff;
    }

    return new Date(b.item.createdAt || b.task.createdAt).getTime() - new Date(a.item.createdAt || a.task.createdAt).getTime();
  });
}

export function filterPortalSubtasks({
  uniqueTasks,
  taskFilter,
  taskScopeFilter,
  taskSearchQuery,
  currentUser,
  currentUserStaffMember,
  activeConversation,
}: {
  uniqueTasks: MosChatTaskItem[];
  taskFilter: 'ACTIVE' | 'MINE' | 'OVERDUE' | 'DONE' | 'ARCHIVED' | 'ALL';
  taskScopeFilter: 'ALL' | 'MINE' | 'SPACE';
  taskSearchQuery: string;
  currentUser: SafeAny;
  currentUserStaffMember?: MosChatStaffMember;
  activeConversation?: MosChatConversation;
}): PortalSubtaskEntry[] {
  const now = dayjs();
  const query = taskSearchQuery.trim().toLowerCase();
  const entries: PortalSubtaskEntry[] = [];

  for (const task of uniqueTasks) {
    if (!Array.isArray(task.checklist) || task.checklist.length === 0) continue;
    if (taskScopeFilter === 'SPACE' && activeConversation && task.conversationId !== activeConversation.id) {
      continue;
    }

    for (const item of task.checklist) {
      if (!item || !item.id) continue;
      const { effectiveAssigneeId, effectiveAssigneeName, effectiveAssigneeAvatar } = resolveSubtaskEffectiveAssignee(
        item,
        task
      );
      const isAssignedToMe = matchesAssigneeIdentity(
        effectiveAssigneeId,
        effectiveAssigneeName,
        currentUser,
        currentUserStaffMember
      );
      const isOverdue = Boolean(!item.done && !task.archived && item.deadline && dayjs(item.deadline).isBefore(now));

      if (taskFilter === 'ACTIVE' && (item.done || task.archived)) continue;
      if (taskFilter === 'MINE' && (item.done || task.archived || !isAssignedToMe)) continue;
      if (taskFilter === 'OVERDUE' && (item.done || task.archived || !isOverdue)) continue;
      if (taskFilter === 'DONE' && (!item.done || task.archived)) continue;
      if (taskFilter === 'ARCHIVED' && !task.archived) continue;

      if (taskScopeFilter === 'MINE' && !isAssignedToMe) continue;

      const entry: PortalSubtaskEntry = {
        task,
        item,
        effectiveAssigneeId,
        effectiveAssigneeName,
        effectiveAssigneeAvatar,
        isAssignedToMe,
        isOverdue,
      };

      if (!matchesSubtaskSearchQuery(entry, query)) continue;
      entries.push(entry);
    }
  }

  return sortSubtaskEntries(entries, activeConversation?.id, taskScopeFilter !== 'SPACE');
}

export function filterMobileSubtasks({
  tasks,
  scopeFilter,
  statusFilter,
  searchQuery,
  activeConvId,
  currentUser,
  currentUserStaffMember,
}: {
  tasks: MosChatTaskItem[];
  scopeFilter: 'all' | 'mine' | 'channel';
  statusFilter: 'pending' | 'overdue' | 'completed' | 'archived' | 'all';
  searchQuery: string;
  activeConvId?: string;
  currentUser: SafeAny;
  currentUserStaffMember?: MosChatStaffMember;
}): PortalSubtaskEntry[] {
  const now = dayjs();
  const query = searchQuery.trim().toLowerCase();
  const entries: PortalSubtaskEntry[] = [];

  for (const task of tasks) {
    if (!Array.isArray(task.checklist) || task.checklist.length === 0) continue;
    if (scopeFilter === 'channel' && task.conversationId && task.conversationId !== activeConvId) {
      continue;
    }

    for (const item of task.checklist) {
      if (!item || !item.id) continue;
      const { effectiveAssigneeId, effectiveAssigneeName, effectiveAssigneeAvatar } = resolveSubtaskEffectiveAssignee(
        item,
        task
      );
      const isAssignedToMe = matchesAssigneeIdentity(
        effectiveAssigneeId,
        effectiveAssigneeName,
        currentUser,
        currentUserStaffMember
      );
      const isOverdue = Boolean(!item.done && !task.archived && item.deadline && dayjs(item.deadline).isBefore(now));

      if (scopeFilter === 'mine' && !isAssignedToMe) continue;

      if (statusFilter === 'pending' && (item.done || task.archived)) continue;
      if (statusFilter === 'overdue' && (item.done || task.archived || !isOverdue)) continue;
      if (statusFilter === 'completed' && (!item.done || task.archived)) continue;
      if (statusFilter === 'archived' && !task.archived) continue;
      if (statusFilter === 'all' && task.archived && !query) continue;

      const entry: PortalSubtaskEntry = {
        task,
        item,
        effectiveAssigneeId,
        effectiveAssigneeName,
        effectiveAssigneeAvatar,
        isAssignedToMe,
        isOverdue,
      };

      if (!matchesSubtaskSearchQuery(entry, query)) continue;
      entries.push(entry);
    }
  }

  return sortSubtaskEntries(entries, activeConvId, true);
}

export function filterPortalTasks({
  uniqueTasks,
  taskFilter,
  taskScopeFilter,
  taskSearchQuery,
  isMyTaskFn,
  activeConversation,
}: {
  uniqueTasks: MosChatTaskItem[];
  taskFilter: 'ACTIVE' | 'MINE' | 'OVERDUE' | 'DONE' | 'ARCHIVED' | 'ALL';
  taskScopeFilter: 'ALL' | 'MINE' | 'SPACE';
  taskSearchQuery: string;
  isMyTaskFn: (t: MosChatTaskItem) => boolean;
  activeConversation?: MosChatConversation;
}): MosChatTaskItem[] {
  const now = dayjs();
  const query = taskSearchQuery.trim().toLowerCase();

  return uniqueTasks.filter((t) => {
    if (taskFilter === 'ACTIVE' && (t.done || t.archived)) return false;
    if (taskFilter === 'MINE' && (t.done || t.archived || !isMyTaskFn(t))) return false;
    if (taskFilter === 'OVERDUE' && (t.done || t.archived || !t.deadline || !dayjs(t.deadline).isBefore(now))) {
      return false;
    }
    if (taskFilter === 'DONE' && (!t.done || t.archived)) return false;
    if (taskFilter === 'ARCHIVED' && !t.archived) return false;

    if (taskScopeFilter === 'MINE' && !isMyTaskFn(t)) return false;
    if (taskScopeFilter === 'SPACE' && activeConversation && t.conversationId !== activeConversation.id) {
      return false;
    }

    if (query) {
      const titleMatch = (t.title || '').toLowerCase().includes(query);
      const codeMatch = (t.id || '').toLowerCase().includes(query);
      const assigneeMatch = (t.assigneeName || '').toLowerCase().includes(query);
      const creatorMatch = (t.creatorName || '').toLowerCase().includes(query);
      const convMatch = (t.conversationName || '').toLowerCase().includes(query);
      if (!titleMatch && !codeMatch && !assigneeMatch && !creatorMatch && !convMatch) {
        return false;
      }
    }

    return true;
  });
}

export function partitionSpaceTasks(filteredTasks: MosChatTaskItem[], activeConversation?: MosChatConversation) {
  if (!activeConversation) {
    return { currentSpaceTasks: [], otherSpaceTasks: filteredTasks };
  }
  const currentSpaceTasks: MosChatTaskItem[] = [];
  const otherSpaceTasks: MosChatTaskItem[] = [];
  for (const t of filteredTasks) {
    if (t.conversationId === activeConversation.id) {
      currentSpaceTasks.push(t);
    } else {
      otherSpaceTasks.push(t);
    }
  }
  return { currentSpaceTasks, otherSpaceTasks };
}
