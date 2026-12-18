/* ═══════════════════════════════════════════════════════════════════════
   Canonical mOS Task Deduplication, Stats & Enrichment (Single Source of Truth)
   - Matches MasterOS UI (`portal-task-selectors.ts`) 100%:
     * Dedupes seed/ghost rows & duplicates by id, conv::msg, missionId, conv::title
     * Overdue rule: `!t.archived && !t.done && t.deadline && Date(t.deadline) < now`
       (never mixes `remindAt` into overdue; consistent with MasterOS UI)
     * Computes `active`, `overdue`, `mine`, `mineSubtasks`, `done`, `archived`, `total`
     * Formats `#TASK-XXXXXX`, `overdueDays`, `assigneeAvatar`, `threadReplyCount`
   ═══════════════════════════════════════════════════════════════════════ */

import type {
  MosChatConversation,
  MosChatStaffMember,
  MosChatTaskChecklistItem,
  MosChatTaskItem,
} from "@mos-lab/shared";
import type { JwtUserPayload } from "../../middlewares/auth.js";

export interface MosTaskStatsSnapshot {
  active: number;
  overdue: number;
  mine: number;
  mine_subtasks: number;
  done: number;
  archived: number;
  total: number;
  header_pending_total: number;
  timezone: "Asia/Ho_Chi_Minh";
  computed_at: string;
}

export interface MosMySubtaskItem {
  task_id: string;
  task_code: string;
  task_title: string;
  space_id: string;
  space_name: string;
  checklist_id: string;
  title: string;
  done: boolean;
  deadline: string | null;
  is_overdue: boolean;
  overdue_days: number;
  assignee_name: string;
  assignee_avatar: string | null;
}

export function formatMosTaskCode(taskId: string): string {
  return `#TASK-${String(taskId || "")
    .replace(/^task_/, "")
    .slice(-6)
    .toUpperCase()}`;
}

export function computeOverdueDays(deadline?: string | null, nowMs = Date.now()): number {
  if (!deadline) return 0;
  const ts = new Date(deadline).getTime();
  if (!Number.isFinite(ts) || ts >= nowMs) return 0;
  return Math.max(0, Math.floor((nowMs - ts) / 86_400_000));
}

export function computeUniqueMosTasks(tasks: MosChatTaskItem[]): MosChatTaskItem[] {
  const out: MosChatTaskItem[] = [];
  const byId = new Map<string, MosChatTaskItem>();
  const byMsgKey = new Map<string, MosChatTaskItem>();
  const byTitleKey = new Map<string, MosChatTaskItem>();
  const byMissionKey = new Map<string, MosChatTaskItem>();

  for (const raw of tasks || []) {
    if (!raw || !raw.id || !String(raw.title || "").trim()) continue;
    if (String(raw.id).startsWith("task-seed-")) continue;
    const missionIdNum = raw.missionId && Number(raw.missionId) > 0 ? Number(raw.missionId) : 0;
    const rawAuthor = String((raw as unknown as Record<string, unknown>).sourceAuthorName || "");
    if (!missionIdNum && (String(raw.assigneeName || "").includes("Hà My") || rawAuthor.includes("Hà My"))) {
      continue;
    }

    const convId = String(raw.conversationId || "").trim();
    const msgId = raw.sourceMessageId ? String(raw.sourceMessageId).trim() : "";
    const normTitle = String(raw.title || "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ");

    const msgKey = convId && msgId ? `${convId}::msg::${msgId}` : "";
    const titleKey = convId && normTitle ? `${convId}::title::${normTitle}` : "";
    const mKey = missionIdNum > 0 ? `mission::${missionIdNum}` : "";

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
      if (raw.archived !== undefined) {
        existing.archived = raw.archived;
        existing.archivedAt = raw.archivedAt ?? existing.archivedAt;
      }
      continue;
    }

    const cloned: MosChatTaskItem = { ...raw };
    if (String(cloned.assigneeName || "").includes("Hà My")) {
      cloned.assigneeName = cloned.creatorName || "Chưa phân công";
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

export function resolveCurrentStaffMember(
  user: JwtUserPayload | undefined,
  staffDirectory: MosChatStaffMember[],
): MosChatStaffMember | undefined {
  if (!user) return undefined;
  const uid = user.id != null ? String(user.id) : "";
  const uname = String(user.username || "").trim().toLowerCase();
  const dname = String(user.displayName || "").trim().toLowerCase();
  return staffDirectory.find(
    (s) =>
      (uid && String(s.id) === uid) ||
      (uname && String(s.username || "").trim().toLowerCase() === uname) ||
      (dname && String(s.displayName || "").trim().toLowerCase() === dname),
  );
}

export function matchesUserAssignee(
  assigneeId: number | string | null | undefined,
  assigneeName: string | null | undefined,
  user: JwtUserPayload | undefined,
  staffMember?: MosChatStaffMember,
): boolean {
  if (!user) return false;
  const myId = user.id != null ? String(user.id).trim() : "";
  const myStaffId = staffMember?.id != null ? String(staffMember.id).trim() : "";
  if (assigneeId != null && String(assigneeId).trim() !== "") {
    const aid = String(assigneeId).trim();
    if ((myId && aid === myId) || (myStaffId && aid === myStaffId)) return true;
  }
  const aName = String(assigneeName || "").trim().toLowerCase();
  if (!aName) return false;
  const candidates = [user.displayName, staffMember?.displayName, user.username]
    .map((v) => String(v || "").trim().toLowerCase())
    .filter(Boolean);
  for (const c of candidates) {
    if (aName === c || aName.includes(c) || c.includes(aName)) return true;
  }
  return false;
}

function resolveSubtaskEffective(item: MosChatTaskChecklistItem, task: MosChatTaskItem) {
  const hasExplicitId = item.assigneeId != null && String(item.assigneeId).trim() !== "";
  const hasExplicitName = Boolean(item.assigneeName && item.assigneeName.trim());
  if (!hasExplicitId && !hasExplicitName) {
    return {
      assigneeId: task.assigneeId ?? null,
      assigneeName: task.assigneeName?.trim() || "Chưa phân công",
      assigneeAvatar: item.assigneeAvatar || null,
    };
  }
  return {
    assigneeId: hasExplicitId ? (item.assigneeId ?? null) : null,
    assigneeName: hasExplicitName ? item.assigneeName!.trim() : task.assigneeName?.trim() || "Chưa phân công",
    assigneeAvatar: item.assigneeAvatar || null,
  };
}

export function resolveAvatarForStaff(
  staffDirectory: MosChatStaffMember[],
  assigneeId?: number | string | null,
  assigneeName?: string | null,
): string | null {
  const idStr = assigneeId != null ? String(assigneeId).trim() : "";
  const nameLow = String(assigneeName || "").trim().toLowerCase();
  const hit = staffDirectory.find(
    (s) =>
      (idStr && String(s.id) === idStr) ||
      (nameLow && String(s.displayName || "").trim().toLowerCase() === nameLow),
  );
  return hit?.avatarUrl || (hit as unknown as Record<string, string | null>)?.avatar || null;
}

export function computeMosTaskStatsAndSubtasks(params: {
  tasks: MosChatTaskItem[];
  conversations: MosChatConversation[];
  staffDirectory: MosChatStaffMember[];
  user?: JwtUserPayload;
  nowMs?: number;
}): {
  uniqueTasks: MosChatTaskItem[];
  stats: MosTaskStatsSnapshot;
  mySubtasks: MosMySubtaskItem[];
  threadMetaByTaskId: Map<string, { threadReplyCount: number; sourceMessageId: string | null }>;
} {
  const nowMs = typeof params.nowMs === "number" ? params.nowMs : Date.now();
  const uniqueTasks = computeUniqueMosTasks(params.tasks || []);
  const staffMember = resolveCurrentStaffMember(params.user, params.staffDirectory || []);

  // Build O(1) lookup for threadReplyCount from conversations
  const msgThreadCountMap = new Map<string, number>();
  for (const conv of params.conversations || []) {
    for (const msg of conv.messages || []) {
      if (msg?.id) {
        msgThreadCountMap.set(`${conv.id}::${msg.id}`, Array.isArray(msg.thread) ? msg.thread.length : 0);
      }
    }
  }

  let active = 0;
  let overdue = 0;
  let mine = 0;
  let mineSubtasks = 0;
  let done = 0;
  let archived = 0;
  const mySubtasks: MosMySubtaskItem[] = [];
  const threadMetaByTaskId = new Map<string, { threadReplyCount: number; sourceMessageId: string | null }>();

  for (const t of uniqueTasks) {
    const due = t.deadline || t.dueAt || null;
    const dueMs = due ? new Date(due).getTime() : NaN;
    const isOverdue = Boolean(!t.archived && !t.done && Number.isFinite(dueMs) && dueMs < nowMs);
    if (t.archived) {
      archived++;
    } else if (t.done) {
      done++;
    } else {
      active++;
      if (isOverdue) overdue++;
    }

    const isMine = Boolean(!t.archived && !t.done && matchesUserAssignee(t.assigneeId, t.assigneeName, params.user, staffMember));
    if (isMine) mine++;

    const srcMsgId = t.sourceMessageId ? String(t.sourceMessageId) : null;
    const replyCount = srcMsgId ? (msgThreadCountMap.get(`${t.conversationId}::${srcMsgId}`) ?? 0) : 0;
    threadMetaByTaskId.set(String(t.id), { threadReplyCount: replyCount, sourceMessageId: srcMsgId });

    if (!t.archived && !t.done && Array.isArray(t.checklist) && t.checklist.length > 0 && params.user) {
      for (const item of t.checklist) {
        if (!item || item.done) continue;
        const eff = resolveSubtaskEffective(item, t);
        if (matchesUserAssignee(eff.assigneeId, eff.assigneeName, params.user, staffMember)) {
          mineSubtasks++;
          const sDue = item.deadline || null;
          const sOverdueDays = computeOverdueDays(sDue, nowMs);
          mySubtasks.push({
            task_id: String(t.id),
            task_code: formatMosTaskCode(String(t.id)),
            task_title: String(t.title || ""),
            space_id: String(t.conversationId || ""),
            space_name: String(t.conversationName || ""),
            checklist_id: String(item.id || ""),
            title: String(item.title || ""),
            done: Boolean(item.done),
            deadline: sDue,
            is_overdue: Boolean(sDue && new Date(sDue).getTime() < nowMs),
            overdue_days: sOverdueDays,
            assignee_name: eff.assigneeName,
            assignee_avatar: eff.assigneeAvatar || resolveAvatarForStaff(params.staffDirectory, eff.assigneeId, eff.assigneeName),
          });
        }
      }
    }
  }

  return {
    uniqueTasks,
    stats: {
      active,
      overdue,
      mine,
      mine_subtasks: mineSubtasks,
      done,
      archived,
      total: uniqueTasks.length,
      header_pending_total: active,
      timezone: "Asia/Ho_Chi_Minh",
      computed_at: new Date(nowMs).toISOString(),
    },
    mySubtasks,
    threadMetaByTaskId,
  };
}
