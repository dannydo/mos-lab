import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { MosChatConversation, MosChatTaskItem } from '@mos-lab/shared';
import {
  computeTaskCounts,
  filterMobileSubtasks,
  filterPortalSubtasks,
  isTaskAssignedToUser,
} from '../utils/portal-task-selectors';
import { MosChatTasksPane } from '../components/MosChatTasksPane';
import { MosChatMobileTasksTab } from '../mobile/MosChatMobileTasksTab';

const mockUpdateTask = vi.fn().mockResolvedValue(true);
const mockToggleTaskDone = vi.fn();

const mockConversations: MosChatConversation[] = [
  {
    id: 'space-ops',
    type: 'space',
    name: 'Vận Hành Salon',
    color: '#d4a84b',
    unreadCount: 0,
    messages: [],
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'space-mkt',
    type: 'space',
    name: 'Marketing & Ads',
    color: '#3b82f6',
    unreadCount: 0,
    messages: [],
    updatedAt: new Date().toISOString(),
  },
];

const currentUser = { id: 6, displayName: 'Danny Do', username: 'danny' };

const sampleTasks: MosChatTaskItem[] = [
  {
    id: 'task-parent-other',
    conversationId: 'space-ops',
    conversationName: 'Vận Hành Salon',
    title: 'Chuẩn bị khai trương chi nhánh mới',
    assigneeId: 10,
    assigneeName: 'Bảo Hân',
    creatorName: 'Bảo Hân',
    priority: 'HIGH',
    remindAt: new Date(Date.now() + 3600_000).toISOString(),
    done: false,
    createdAt: new Date().toISOString(),
    checklist: [
      {
        id: 'chk-mine-on-other',
        title: '[VH] Duyệt ngân sách trang trí mặt tiền',
        done: false,
        assigneeId: 6,
        assigneeName: 'Danny Do',
        deadline: new Date(Date.now() + 7200_000).toISOString(),
        createdAt: new Date().toISOString(),
      },
      {
        id: 'chk-other-on-other',
        title: 'Đặt hoa khai trương',
        done: false,
        assigneeId: 10,
        assigneeName: 'Bảo Hân',
        createdAt: new Date().toISOString(),
      },
    ],
  },
  {
    id: 'task-parent-mine',
    conversationId: 'space-mkt',
    conversationName: 'Marketing & Ads',
    title: 'Review chiến dịch tháng 12',
    assigneeId: 6,
    assigneeName: 'Danny Do',
    creatorName: 'Danny Do',
    priority: 'NORMAL',
    remindAt: new Date(Date.now() + 3600_000).toISOString(),
    done: false,
    createdAt: new Date().toISOString(),
    checklist: [
      {
        id: 'chk-inherited-mine',
        title: 'Kiểm tra KPI tuần 1',
        done: false,
        deadline: new Date(Date.now() - 3600_000).toISOString(), // overdue
        createdAt: new Date().toISOString(),
      },
      {
        id: 'chk-reassigned-other',
        title: 'Xuất report Facebook Ads',
        done: false,
        assigneeId: 22,
        assigneeName: 'Minh Thư',
        createdAt: new Date().toISOString(),
      },
      {
        id: 'chk-done-mine',
        title: 'Chốt ngân sách video',
        done: true,
        assigneeId: 6,
        assigneeName: 'Danny Do',
        createdAt: new Date().toISOString(),
      },
    ],
  },
];

vi.mock('../context/MosChatContext', () => ({
  useMosChat: () => ({
    tasks: sampleTasks,
    toggleTaskDone: mockToggleTaskDone,
    updateTask: mockUpdateTask,
    activeConvId: 'space-ops',
    currentUser,
    activeConversation: mockConversations[0],
    staffDirectory: [
      { id: 6, displayName: 'Danny Do', role: 'Admin' },
      { id: 10, displayName: 'Bảo Hân', role: 'Quản lý' },
      { id: 22, displayName: 'Minh Thư', role: 'Marketing' },
    ],
  }),
}));

vi.mock('../../../context/ThemeContext', () => ({
  useTheme: () => ({ themeMode: 'dark' }),
}));

describe('MOS-FEAT-288 Subtasks filtering & section UI', () => {
  it('filters subtasks assigned to current user including those inside other owners parent tasks', () => {
    const mineSubtasks = filterPortalSubtasks({
      uniqueTasks: sampleTasks,
      taskFilter: 'MINE',
      taskScopeFilter: 'ALL',
      taskSearchQuery: '',
      currentUser,
      activeConversation: mockConversations[0],
    });

    expect(mineSubtasks.map((s) => s.item.id)).toEqual(['chk-mine-on-other', 'chk-inherited-mine']);
  });

  it('supports OVERDUE, DONE, SPACE, and search query filters on subtasks', () => {
    const overdue = filterPortalSubtasks({
      uniqueTasks: sampleTasks,
      taskFilter: 'OVERDUE',
      taskScopeFilter: 'ALL',
      taskSearchQuery: '',
      currentUser,
    });
    expect(overdue.map((s) => s.item.id)).toEqual(['chk-inherited-mine']);

    const done = filterPortalSubtasks({
      uniqueTasks: sampleTasks,
      taskFilter: 'DONE',
      taskScopeFilter: 'MINE',
      taskSearchQuery: '',
      currentUser,
    });
    expect(done.map((s) => s.item.id)).toEqual(['chk-done-mine']);

    const spaceOnly = filterPortalSubtasks({
      uniqueTasks: sampleTasks,
      taskFilter: 'ACTIVE',
      taskScopeFilter: 'SPACE',
      taskSearchQuery: 'ngân sách',
      currentUser,
      activeConversation: mockConversations[0],
    });
    expect(spaceOnly.map((s) => s.item.id)).toEqual(['chk-mine-on-other']);
  });

  it('computes mineSubtasks count accurately in computeTaskCounts', () => {
    const counts = computeTaskCounts(
      sampleTasks,
      (t) => isTaskAssignedToUser(t, currentUser),
      mockConversations[0],
      currentUser
    );
    expect(counts.mine).toBe(1);
    expect(counts.mineSubtasks).toBe(2);
  });

  it('filters mobile subtasks correctly for mine scope', () => {
    const mobileMine = filterMobileSubtasks({
      tasks: sampleTasks,
      scopeFilter: 'mine',
      statusFilter: 'pending',
      searchQuery: '',
      activeConvId: 'space-ops',
      currentUser,
    });
    expect(mobileMine.map((s) => s.item.id)).toEqual(['chk-mine-on-other', 'chk-inherited-mine']);
  });

  it('renders MosChatTasksPane subtasks section when filtering Của tôi and toggles subtask done', () => {
    const onToggleSubtaskDone = vi.fn();
    const mineSubtasks = filterPortalSubtasks({
      uniqueTasks: sampleTasks,
      taskFilter: 'MINE',
      taskScopeFilter: 'ALL',
      taskSearchQuery: '',
      currentUser,
      activeConversation: mockConversations[0],
    });
    const counts = computeTaskCounts(
      sampleTasks,
      (t) => isTaskAssignedToUser(t, currentUser),
      mockConversations[0],
      currentUser
    );

    render(
      <MosChatTasksPane
        activeConversation={mockConversations[0]}
        isDark={true}
        surfaceBg="#0f172a"
        surfaceRaised="#1e293b"
        borderColor="rgba(255,255,255,0.1)"
        token={{ colorText: '#f8fafc', colorTextSecondary: '#94a3b8' }}
        uniqueTasks={sampleTasks}
        taskCounts={counts}
        taskSearchQuery=""
        setTaskSearchQuery={vi.fn()}
        taskScopeFilter="ALL"
        setTaskScopeFilter={vi.fn()}
        taskFilter="MINE"
        setTaskFilter={vi.fn()}
        currentSpaceTasks={[]}
        otherSpaceTasks={[]}
        filteredTasks={[]}
        filteredSubtasks={mineSubtasks}
        conversations={mockConversations}
        collapseOtherSpaces={false}
        setCollapseOtherSpaces={vi.fn()}
        triggerTaskReminderAlert={vi.fn()}
        openTaskModalFromMessage={vi.fn()}
        onToggleSubtaskDone={onToggleSubtaskDone}
        renderTaskCard={(t) => <div key={t.id}>{t.title}</div>}
        renderLiveMissionCard={() => null}
      />
    );

    expect(screen.getByText('Của tôi (1 · 2 subtask)')).toBeInTheDocument();
    expect(screen.getByTestId('mos-chat-subtasks-section')).toBeInTheDocument();
    expect(screen.getByText('Các Subtask của tôi')).toBeInTheDocument();
    expect(screen.getByText('2 subtask')).toBeInTheDocument();
    expect(screen.getByText('Duyệt ngân sách trang trí mặt tiền')).toBeInTheDocument();
    expect(screen.getByText('Kiểm tra KPI tuần 1')).toBeInTheDocument();
    // Should NOT show empty-state blocker because subtasks exist
    expect(screen.queryByText('Chưa có đầu việc hoặc nhắc hẹn nào')).toBeNull();

    fireEvent.click(screen.getByLabelText('Hoàn thành subtask Duyệt ngân sách trang trí mặt tiền'));
    expect(onToggleSubtaskDone).toHaveBeenCalledWith('task-parent-other', 'chk-mine-on-other');
  });

  it('renders MosChatMobileTasksTab subtasks section when filtering Của tôi and toggles subtask', () => {
    const onSelectTask = vi.fn();
    render(<MosChatMobileTasksTab onOpenCreateTaskModal={vi.fn()} onSelectTask={onSelectTask} />);

    fireEvent.click(screen.getByRole('button', { name: /Của tôi/i }));

    expect(screen.getByTestId('mos-chat-mobile-subtasks-section')).toBeInTheDocument();
    expect(screen.getByText('Các Subtask của tôi')).toBeInTheDocument();
    expect(screen.getByText('Duyệt ngân sách trang trí mặt tiền')).toBeInTheDocument();
    expect(screen.getByText('Kiểm tra KPI tuần 1')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Hoàn thành subtask Duyệt ngân sách trang trí mặt tiền'));
    expect(mockUpdateTask).toHaveBeenCalledWith('task-parent-other', {
      checklistAction: 'toggle',
      checklistItemId: 'chk-mine-on-other',
    });
  });
});
