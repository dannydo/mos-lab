"use client";

import React, { useState } from "react";
import { ChevronDown, ChevronUp, ExternalLink, Hash, ListTodo, MessageSquareReply } from "lucide-react";

export interface MaiNativeBlock {
  id: string;
  type: string;
  title?: string;
  subtitle?: string;
  data?: Record<string, any>;
}

interface Props {
  blocks: MaiNativeBlock[];
  isDark: boolean;
  onQuickPrompt?: (prompt: string) => void;
}

export const MaiNativeBlocksRenderer: React.FC<Props> = ({ blocks, isDark, onQuickPrompt }) => {
  const [filterByBlk, setFilterByBlk] = useState<Record<string, "all" | "mine" | "overdue" | "urgent">>({});
  const [expandedList, setExpandedList] = useState<Record<string, boolean>>({});
  const [expandedTaskCl, setExpandedTaskCl] = useState<Record<string, boolean>>({});

  if (!Array.isArray(blocks) || blocks.length === 0) return null;

  const cardBg = isDark
    ? "bg-[#191920] border-white/10 text-slate-100"
    : "bg-white border-slate-200 text-slate-800 shadow-xs";
  const rowBg = isDark ? "bg-white/[0.03] border-white/10" : "bg-slate-50/70 border-slate-200/80";

  return (
    <div className="w-full flex flex-col gap-2">
      {blocks.map((blk) => {
        const d = blk.data || {};

        if (blk.type === "mos_task_briefing") {
          const allTasks: any[] = Array.isArray(d.tasks) ? d.tasks : [];
          const st = d.stats || {};
          const curFilter = filterByBlk[blk.id] || "all";
          const filtered = allTasks.filter((t) => {
            if (curFilter === "mine") return Boolean(t.is_assigned_to_me);
            if (curFilter === "overdue") return Boolean(t.is_overdue);
            if (curFilter === "urgent") return t.priority === "URGENT" || t.priority === "HIGH" || t.priority === "P1";
            return true;
          });
          const showAll = Boolean(expandedList[blk.id]);
          const shown = showAll ? filtered : filtered.slice(0, 6);

          return (
            <div key={blk.id} className={`w-full rounded-2xl p-3 border text-xs ${cardBg}`}>
              <div className="flex items-start justify-between gap-2 mb-2">
                <div className="min-w-0">
                  <div className="font-bold text-[13px] flex items-center gap-1.5">
                    <ListTodo size={14} className="text-amber-500 shrink-0" />
                    <span className="truncate">{blk.title || "Kho Công Việc MasterOS"}</span>
                  </div>
                  <div className={`text-[11px] mt-0.5 ${isDark ? "text-slate-400" : "text-slate-500"}`}>
                    {Number(st.active ?? allTasks.length)} đang làm ·{" "}
                    <span className={Number(st.overdue || 0) > 0 ? "text-rose-500 font-semibold" : ""}>
                      {Number(st.overdue ?? 0)} quá hạn
                    </span>{" "}
                    · {Number(st.mine ?? 0)} của bạn
                    {Number(st.mine_subtasks || 0) > 0 ? ` (${Number(st.mine_subtasks)} subtask)` : ""}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 mb-2">
                {(
                  [
                    ["all", `Tất cả (${allTasks.length})`],
                    ["mine", `Của tôi (${allTasks.filter((t) => t.is_assigned_to_me).length})`],
                    ["overdue", `Quá hạn (${allTasks.filter((t) => t.is_overdue).length})`],
                    ["urgent", `Ưu tiên (${allTasks.filter((t) => t.priority === "URGENT" || t.priority === "HIGH").length})`],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setFilterByBlk((prev) => ({ ...prev, [blk.id]: k }))}
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                      curFilter === k
                        ? isDark
                          ? "bg-amber-400 text-slate-950 border-amber-400"
                          : "bg-slate-900 text-white border-slate-900"
                        : isDark
                          ? "bg-white/5 text-slate-300 border-white/10"
                          : "bg-slate-100 text-slate-600 border-slate-200"
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              <div className="flex flex-col gap-1.5">
                {shown.map((t: any) => {
                  const clOpen = Boolean(expandedTaskCl[t.mos_task_id]);
                  const initials = String(t.assignee_name || "M").trim().slice(0, 2).toUpperCase();
                  return (
                    <div key={t.mos_task_id} className={`rounded-xl p-2 border ${rowBg}`}>
                      <div className="flex items-start gap-2">
                        {t.assignee_avatar ? (
                          <img
                            src={t.assignee_avatar}
                            alt={t.assignee_name}
                            className="w-6 h-6 rounded-full object-cover shrink-0 mt-0.5"
                          />
                        ) : (
                          <span className="w-6 h-6 rounded-full bg-amber-500/20 text-amber-500 text-[10px] font-bold inline-flex items-center justify-center shrink-0 mt-0.5">
                            {initials}
                          </span>
                        )}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono text-[10px] font-bold text-slate-400">{t.task_code}</span>
                            {(t.priority === "URGENT" || t.priority === "HIGH") && (
                              <span className="px-1 py-0.2 rounded text-[10px] font-bold bg-amber-500/20 text-amber-400">
                                {t.priority === "URGENT" ? "P1" : "P2"}
                              </span>
                            )}
                            {t.is_overdue && (
                              <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-rose-500/20 text-rose-400">
                                Trễ {Number(t.overdue_days || 0) > 0 ? `${t.overdue_days} ngày` : "hạn"}
                              </span>
                            )}
                          </div>
                          <div className="font-semibold text-[12.5px] leading-snug mt-0.5">{t.title}</div>
                          <div className={`flex items-center gap-2 flex-wrap mt-1 text-[11px] ${isDark ? "text-slate-400" : "text-slate-500"}`}>
                            <span className="inline-flex items-center gap-0.5">
                              <Hash size={10} />
                              {t.space_name || "Space"}
                            </span>
                            <span>· {t.assignee_name}</span>
                            {Number(t.checklist_total || 0) > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedTaskCl((p) => ({ ...p, [t.mos_task_id]: !p[t.mos_task_id] }))
                                }
                                className="inline-flex items-center gap-0.5 font-semibold text-amber-500 cursor-pointer"
                              >
                                · {t.checklist_done}/{t.checklist_total}
                                {clOpen ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
                              </button>
                            )}
                            {t.thread_url && (
                              <a
                                href={t.thread_url}
                                className="inline-flex items-center gap-0.5 text-sky-400 hover:underline font-medium"
                              >
                                <MessageSquareReply size={10} />
                                Luồng{Number(t.thread_reply_count || 0) > 0 ? ` (${t.thread_reply_count})` : ""}
                              </a>
                            )}
                            {t.deep_link && (
                              <a
                                href={t.deep_link}
                                className="inline-flex items-center gap-0.5 text-amber-500 hover:underline font-medium"
                              >
                                Mở <ExternalLink size={10} />
                              </a>
                            )}
                            {onQuickPrompt && (
                              <button
                                type="button"
                                onClick={() =>
                                  onQuickPrompt(
                                    `Kiểm tra chi tiết và bằng chứng hoàn thành của task ${t.task_code || ""} "${t.title}" (ID: ${t.mos_task_id})`,
                                  )
                                }
                                className="px-1.5 py-0.5 rounded border border-amber-500/30 text-amber-500 text-[10.5px] font-semibold cursor-pointer"
                              >
                                Rà soát
                              </button>
                            )}
                          </div>
                          {clOpen && Array.isArray(t.checklist) && t.checklist.length > 0 && (
                            <div className="mt-1.5 pt-1.5 border-t border-white/10 space-y-0.5">
                              {t.checklist.map((c: any) => (
                                <div
                                  key={c.id}
                                  className={`text-[11px] ${c.done ? "line-through text-emerald-500" : ""}`}
                                >
                                  {c.done ? "☑" : "☐"} {c.title}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {filtered.length > 6 && (
                <button
                  type="button"
                  onClick={() => setExpandedList((p) => ({ ...p, [blk.id]: !p[blk.id] }))}
                  className="mt-2 text-[11px] font-semibold text-amber-500 hover:underline cursor-pointer"
                >
                  {showAll ? "Thu gọn danh sách" : `Xem thêm ${filtered.length - 6} đầu việc`}
                </button>
              )}
            </div>
          );
        }

        if (blk.type === "mos_task_detail" && Array.isArray(d.tasks) && d.tasks.length > 0) {
          return (
            <div key={blk.id} className={`w-full rounded-2xl p-3 border text-xs ${cardBg}`}>
              <div className="font-bold text-[13px] mb-1.5">{blk.title || "Chi tiết ngữ cảnh Task"}</div>
              <div className="flex flex-col gap-2">
                {d.tasks.map((t: any) => (
                  <div key={t.mos_task_id} className={`rounded-xl p-2.5 border ${rowBg}`}>
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold text-[12.5px]">
                        <span className="font-mono text-[10.5px] text-slate-400 mr-1.5">{t.task_code}</span>
                        {t.title}
                      </div>
                      <div className="flex items-center gap-2 shrink-0 text-[11px]">
                        {t.thread_url && (
                          <a href={t.thread_url} className="text-sky-400 hover:underline font-medium">
                            Luồng ({Number(t.thread_reply_count || 0)})
                          </a>
                        )}
                        {t.deep_link && (
                          <a href={t.deep_link} className="text-amber-500 hover:underline font-medium">
                            Mở Task
                          </a>
                        )}
                      </div>
                    </div>
                    {Array.isArray(t.checklist) && t.checklist.length > 0 && (
                      <div className="mt-1.5 space-y-0.5 text-[11px]">
                        {t.checklist.map((c: any) => (
                          <div key={c.id} className={c.done ? "line-through text-emerald-500" : ""}>
                            {c.done ? "☑" : "☐"} {c.title}
                          </div>
                        ))}
                      </div>
                    )}
                    {Array.isArray(t.full_thread_replies) && t.full_thread_replies.length > 0 && (
                      <div className="mt-1.5 pt-1.5 border-t border-white/10 text-[11px] opacity-85">
                        <div className="font-semibold mb-0.5">
                          Luồng gốc ({t.full_thread_replies.length} phản hồi):
                        </div>
                        {t.full_thread_replies.slice(-3).map((r: any) => (
                          <div key={r.message_id}>
                            • <strong>{r.sender_name}:</strong> {r.preview}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          );
        }

        return null;
      })}
    </div>
  );
};
