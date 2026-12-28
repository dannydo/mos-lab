'use client';

import { useState } from 'react';
import { Avatar, Dropdown, theme, type MenuProps } from 'antd';
import { UsersRound } from 'lucide-react';
import { HeaderActionIndicator } from '../ui/HeaderActionIndicator';
import { HeaderIconButton } from '../ui/HeaderIconButton';
import type { DashboardOnlineMember } from './useDashboardHeaderPolling';

const VISIBLE_MEMBERS = 3;

interface HeaderOnlineStaffProps {
  members: DashboardOnlineMember[];
  menuItems: MenuProps['items'];
  onOpenMember: (id: string) => void;
}

export function HeaderOnlineStaff({ members, menuItems, onOpenMember }: HeaderOnlineStaffProps) {
  const { token } = theme.useToken();
  const [open, setOpen] = useState(false);

  return (
    <div className="dashboard-header-online" role="group" aria-label="Nhân sự đang online">
      <Dropdown
        autoFocus
        menu={{ items: menuItems, onClick: () => setOpen(false) }}
        open={open}
        onOpenChange={setOpen}
        placement="bottomRight"
        trigger={['click']}
      >
        <HeaderActionIndicator variant="count" count={members.length} color={token.colorSuccessActive}>
          <HeaderIconButton
            action="online-staff"
            label={members.length ? `Ai đang online, ${members.length} người` : 'Ai đang online'}
            desktopLabel="Đang online"
            icon={UsersRound}
            aria-haspopup="menu"
            aria-expanded={open}
            title="Ai đang online"
            showTooltip={false}
          />
        </HeaderActionIndicator>
      </Dropdown>

      {members.length > 0 && (
        <div className="dashboard-online-member-stack">
          {members.slice(0, VISIBLE_MEMBERS).map((member, index) => (
            <button
              key={member.id || member.initials}
              type="button"
              className="dashboard-online-member-action"
              aria-label={`Mở KPI đội telesales của ${member.name}`}
              title={member.name}
              onClick={() => onOpenMember(member.id || member.initials)}
              style={{ zIndex: VISIBLE_MEMBERS - index }}
            >
              <Avatar
                size={32}
                className="dashboard-online-member-avatar"
                src={member.avatarUrl}
                style={{ background: member.color, borderColor: token.colorBgContainer }}
              >
                {member.initials}
              </Avatar>
              <span
                aria-hidden="true"
                className="dashboard-online-member-status"
                style={{ backgroundColor: token.colorSuccess, borderColor: token.colorBgContainer }}
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
