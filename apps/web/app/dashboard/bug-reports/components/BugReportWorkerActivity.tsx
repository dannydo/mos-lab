'use client';

import { Button, Switch, Tooltip, Typography } from 'antd';
import type {
  BugReportLiveWorkerActivity,
  BugReportSummary,
  InboxWorkerStatusSummary,
  RequestClassifierWorkerHealth,
} from '@mos-lab/shared';
import type { useMissionWorkers } from '../hooks/useMissionWorkers';
import type { LucideIcon } from 'lucide-react';
import { Bot, Monitor, RefreshCw, Sparkles } from 'lucide-react';
import { AppIcon } from '../../../../components/ui';
import { bugReportWorkerActivity, formatElapsed, formatProgressUpdated } from '../bug-report-presenters';

const { Text } = Typography;

export function BugReportWorkerActivityCell({ report }: { report: BugReportSummary }) {
  const activity = bugReportWorkerActivity(report);
  return (
    <div className="min-w-0 space-y-1 text-xs">
      <div className="flex items-start gap-1.5">
        <span className="mt-0.5 shrink-0 text-sky-600 dark:text-sky-400">
          <AppIcon icon={Bot} size="sm" />
        </span>
        <Text className="min-w-0" ellipsis={{ tooltip: activity.headline }}>
          {activity.headline}
        </Text>
      </div>
      {activity.elapsed && (
        <Text type="secondary" className="block tabular-nums">
          {activity.elapsed}
        </Text>
      )}
      {activity.evidence && (
        <Text type="secondary" className="block" ellipsis={{ tooltip: activity.evidence }}>
          {activity.evidence}
        </Text>
      )}
    </div>
  );
}

function livePhaseLabel(phase: string): string {
  if (phase === 'COMMITTING') return 'Tạo commit';
  if (phase === 'DEPLOYING') return 'Deploy';
  return 'Code/test';
}

function WorkerDebugTooltip({ worker, reports }: { worker: InboxWorkerStatusSummary; reports: BugReportSummary[] }) {
  const activeTask = worker.activeTask;
  const liveReport = activeTask ? reports.find((report) => report.id === activeTask.ticketId) : null;
  const liveActivity = liveReport ? bugReportWorkerActivity(liveReport) : null;
  const liveElapsed = activeTask?.startedAt ? `Đã chạy ${formatElapsed(activeTask.startedAt)}` : null;
  const liveEvidence = activeTask?.lastProgressAt ? formatProgressUpdated(activeTask.lastProgressAt) : null;

  return (
    <div className="max-w-xs space-y-1.5 p-1 text-xs">
      <div className="flex items-center justify-between gap-3 border-b border-white/15 pb-1 font-medium text-white">
        <span>{worker.name}</span>
        <span className={worker.isOnline ? 'text-emerald-400' : 'text-slate-400'}>
          {worker.isOnline ? '● Online' : '○ Offline'}
        </span>
      </div>

      <div className="space-y-1 text-[11px] text-slate-300">
        <div>
          <span className="text-slate-400">Heartbeat: </span>
          <span className="tabular-nums">
            {worker.lastSeenAt ? new Date(worker.lastSeenAt).toLocaleTimeString('vi-VN') : 'Chưa có'}
          </span>
        </div>

        {typeof worker.maxCodingSlots === 'number' && (
          <div>
            <span className="text-slate-400">Coding sessions: </span>
            <span className="font-semibold text-white tabular-nums">
              {worker.activeCodingCount ?? 0}/{worker.maxCodingSlots} slot
            </span>
            <div className="text-[10px] text-slate-400 mt-0.5">
              {(worker.activeCodingCount ?? 0) >= worker.maxCodingSlots
                ? `Đã đủ ${worker.maxCodingSlots} session đang code, ticket mới sẽ xếp hàng chờ hoặc tràn sang máy còn lại.`
                : `Tối đa ${worker.maxCodingSlots} session song song trên máy này.`}
            </div>
          </div>
        )}

        {activeTask ? (
          <>
            <div>
              <span className="text-slate-400">Nhiệm vụ: </span>
              <span className="font-semibold text-white">{activeTask.ticketKey}</span>
              {activeTask.title && <div className="truncate text-slate-300 italic">{activeTask.title}</div>}
            </div>
            <div>
              <span className="text-slate-400">Giai đoạn: </span>
              <span>{liveActivity?.headline || livePhaseLabel(activeTask.phase)}</span>
            </div>
            {liveElapsed && (
              <div>
                <span className="text-slate-400">Thời gian: </span>
                <span className="tabular-nums">{liveElapsed}</span>
              </div>
            )}
            {liveEvidence && (
              <div>
                <span className="text-slate-400">Bằng chứng: </span>
                <span>{liveEvidence}</span>
              </div>
            )}
          </>
        ) : (
          <div>
            <span className="text-slate-400">Trạng thái: </span>
            <span>{worker.isOnline ? 'Sẵn sàng nhận ticket (Idle)' : 'Tạm dừng (Offline)'}</span>
          </div>
        )}
      </div>
    </div>
  );
}

type Controls = ReturnType<typeof useMissionWorkers>;

function EngineSwitches({
  controls,
  canManage,
  host,
}: {
  controls: Controls;
  canManage: boolean;
  host: 'MAC' | 'ZORIN';
}) {
  const machine = host === 'MAC' ? 'Mac' : 'Zorin';
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      {(['CODEX', 'AG'] as const).map((engine) => {
        const id = `${engine}_${host}` as const;
        const state = controls.workers.find((item) => item.id === id);
        const label = engine === 'CODEX' ? 'Codex' : 'Antigravity';
        const status =
          !state || state.enabled === null
            ? 'Chưa kết nối'
            : !state.enabled
              ? 'Đã tắt'
              : state.ready
                ? 'Online'
                : 'Offline';
        const title =
          state?.enabled && !state.ready
            ? engine === 'AG'
              ? 'Đã bật nhận việc. Mở Antigravity trên ' + machine + ' để kết nối.'
              : 'Đã bật nhận việc. Kiểm tra Codex trên ' + machine + '.'
            : 'Bật hoặc tắt nhận Mission mới. Ticket đang chạy sẽ tiếp tục.';
        return (
          <Tooltip key={id} title={title}>
            <div className="inline-flex items-center gap-1.5 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-200">{label}</span>
              <span
                className={
                  status === 'Online'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : status === 'Offline'
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-slate-500 dark:text-slate-400'
                }
              >
                {status}
              </span>
              {canManage && (
                <Switch
                  size="small"
                  aria-label={label + ' ' + machine}
                  checked={state?.enabled === true}
                  disabled={state?.enabled == null || controls.pending !== null}
                  loading={controls.pending === id}
                  onChange={(enabled) => void controls.toggle(id, enabled)}
                />
              )}
            </div>
          </Tooltip>
        );
      })}
    </div>
  );
}

function MinimalWorkerPill({
  worker,
  onOpen,
  reports,
  icon,
  controls,
  canManage = false,
}: {
  controls?: Controls;
  canManage?: boolean;
  worker: InboxWorkerStatusSummary;
  onOpen: (id: number) => void;
  reports: BugReportSummary[];
  icon: LucideIcon;
}) {
  const host = worker.id === 'AG_WIN' ? 'ZORIN' : 'MAC';
  const isOnline = controls
    ? controls.workers.some((w) => w.id.endsWith('_' + host) && w.enabled && w.ready)
    : worker.isOnline;
  const activeTask = worker.activeTask;
  const shortName = controls
    ? host === 'ZORIN'
      ? 'Zorin'
      : 'Mac'
    : worker.id === 'AG_WIN'
      ? 'Zorin AG'
      : worker.id === 'AG_MAC'
        ? 'Mac AG'
        : worker.id === 'AG'
          ? 'AG'
          : 'Codex';
  const isAgNode = worker.id === 'AG_WIN' || worker.id === 'AG_MAC' || worker.id === 'AG';
  const hasSlotInfo = isAgNode && typeof worker.maxCodingSlots === 'number';
  const maxSlots = worker.maxCodingSlots ?? 2;
  const isSlotsFull = (worker.activeCodingCount ?? 0) >= maxSlots;

  return (
    <div className="flex flex-wrap items-center gap-2 py-1">
      <Tooltip
        title={
          <WorkerDebugTooltip
            worker={{
              ...worker,
              isOnline,
              name: shortName,
              lastSeenAt: controls
                ? (controls.workers
                    .filter((w) => w.id.endsWith('_' + host))
                    .map((w) => w.lastSeenAt)
                    .sort()
                    .at(-1) ?? null)
                : worker.lastSeenAt,
            }}
            reports={reports}
          />
        }
        placement="bottom"
      >
        <div className="inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-0.5 text-xs transition-colors hover:bg-slate-200/50 dark:hover:bg-slate-800/60">
          <AppIcon
            icon={icon}
            size="sm"
            className={
              worker.id === 'AG_WIN'
                ? 'text-emerald-600 dark:text-emerald-400'
                : isAgNode
                  ? 'text-indigo-600 dark:text-indigo-400'
                  : 'text-sky-600 dark:text-sky-400'
            }
          />
          <span className="font-semibold tracking-tight text-slate-800 dark:text-slate-200">{shortName}</span>
          {!controls && (
            <>
              <span
                className={`size-2 shrink-0 rounded-full transition-shadow ${
                  isOnline ? 'bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.6)]' : 'bg-slate-400 dark:bg-slate-600'
                }`}
              />
              <span className="text-[11px] text-slate-500 dark:text-slate-400">{isOnline ? 'Online' : 'Offline'}</span>
            </>
          )}

          {hasSlotInfo && (
            <span
              className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold tabular-nums border leading-none ${
                isSlotsFull
                  ? 'bg-amber-500/10 text-amber-600 border-amber-500/20 dark:bg-amber-400/10 dark:text-amber-400 dark:border-amber-400/20'
                  : 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20 dark:bg-emerald-400/10 dark:text-emerald-400 dark:border-emerald-400/20'
              }`}
            >
              {worker.activeCodingCount ?? 0}/{worker.maxCodingSlots} slot
            </span>
          )}

          {activeTask && (
            <span className="ml-1 inline-flex items-center gap-1 border-l border-slate-300/60 pl-1.5 dark:border-slate-700/60">
              <Button
                type="link"
                size="small"
                className="!h-auto !p-0 !text-xs font-semibold text-sky-600 hover:underline dark:text-sky-400"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpen(activeTask.ticketId);
                }}
              >
                {activeTask.ticketKey}
              </Button>
              <span className="font-normal text-[10px] text-slate-500 dark:text-slate-400">
                ({livePhaseLabel(activeTask.phase)})
              </span>
            </span>
          )}
        </div>
      </Tooltip>
      {controls && <EngineSwitches controls={controls} canManage={canManage} host={host} />}
    </div>
  );
}

/**
 * Minimalist live worker status bar for mOS Inbox (Antigravity & Codex IDE).
 * Designed for low-profile inspection and debugging with rich hover tooltips.
 */
export function InboxWorkerLiveBar({
  reports,
  onOpen,
  liveWorker,
  health,
  loading,
  error,
  onRefresh,
  controls,
  canManage,
}: {
  controls?: Controls;
  canManage?: boolean;
  reports: BugReportSummary[];
  onOpen: (id: number) => void;
  liveWorker: BugReportLiveWorkerActivity | null;
  health: RequestClassifierWorkerHealth | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}) {
  const winWorker: InboxWorkerStatusSummary = health?.workers?.agWin ?? {
    id: 'AG_WIN',
    name: 'Zorin AG',
    isOnline: Boolean(health?.state === 'ONLINE' && health?.workers?.ag?.isOnline),
    lastSeenAt: health?.lastHeartbeatAt ?? null,
    activeCodingCount: 0,
    maxCodingSlots: 2,
    activeTask:
      liveWorker &&
      (liveWorker.workerId?.toLowerCase().includes('win') || liveWorker.workerId?.toLowerCase().includes('zorin'))
        ? {
            ticketId: liveWorker.ticketId,
            ticketKey: liveWorker.ticketKey,
            phase: liveWorker.phase,
            startedAt: liveWorker.startedAt,
            lastProgressAt: liveWorker.lastProgressAt,
          }
        : null,
  };

  const macWorker: InboxWorkerStatusSummary = health?.workers?.agMac ?? {
    id: 'AG_MAC',
    name: 'Mac AG',
    isOnline: Boolean(health?.workers?.ag?.isOnline && !health?.workers?.agWin?.isOnline),
    lastSeenAt: health?.workers?.ag?.lastSeenAt ?? null,
    activeCodingCount: 0,
    maxCodingSlots: 2,
    activeTask:
      liveWorker &&
      !liveWorker.workerId?.toLowerCase().includes('win') &&
      !liveWorker.workerId?.toLowerCase().includes('zorin') &&
      !liveWorker.workerId?.startsWith('ide-')
        ? {
            ticketId: liveWorker.ticketId,
            ticketKey: liveWorker.ticketKey,
            phase: liveWorker.phase,
            startedAt: liveWorker.startedAt,
            lastProgressAt: liveWorker.lastProgressAt,
          }
        : null,
  };

  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200/80 bg-slate-50/70 px-2.5 py-1 text-xs shadow-xs dark:border-slate-800/80 dark:bg-slate-900/40">
      <div className="flex flex-wrap items-center gap-2">
        <MinimalWorkerPill
          controls={controls}
          canManage={canManage}
          worker={winWorker}
          onOpen={onOpen}
          reports={reports}
          icon={Monitor}
        />
        <span className="hidden h-4 w-px bg-slate-200 dark:bg-slate-800 xl:block" />
        <MinimalWorkerPill
          controls={controls}
          canManage={canManage}
          worker={macWorker}
          onOpen={onOpen}
          reports={reports}
          icon={Sparkles}
        />
      </div>

      <div className="flex items-center gap-1.5">
        {controls?.error && (
          <span role="alert" className="text-rose-600 dark:text-rose-400">
            {controls.error}
          </span>
        )}
        {error && (
          <Tooltip title={error}>
            <span className="size-2 rounded-full bg-rose-500 shadow-[0_0_6px_rgba(244,63,94,0.6)]" />
          </Tooltip>
        )}
        <Tooltip title="Tải lại trạng thái worker">
          <button
            type="button"
            aria-label="Tải lại trạng thái worker"
            onClick={onRefresh}
            className="inline-flex size-6 items-center justify-center rounded text-slate-400 transition-colors hover:bg-slate-200/60 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <RefreshCw className={`size-3 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </Tooltip>
      </div>
    </div>
  );
}
