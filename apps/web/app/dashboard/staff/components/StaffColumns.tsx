'use client';

import { TableIndexHeader, CopyPhoneButton } from '~/components/ui';

import React from 'react';
import { Space, Badge, Avatar, Typography, Tag, Switch, Tooltip, Popconfirm, Button } from 'antd';
import {
  UserOutlined,
  PhoneOutlined,
  MailOutlined,
  KeyOutlined,
  EyeOutlined,
  EditOutlined,
  DeleteOutlined,
  UnlockOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { isAdminOrSuperAdminRole, isSuperAdminRole, calculateStaffSeniority, Staff, Role } from '@mos-lab/shared';

import { ColumnsType } from 'antd/es/table';

const { Text } = Typography;

interface StaffColumnsOptions {
  currentPage?: number;
  pageSize?: number;
  roles: Role[];
  token: SafeAny;
  handleToggleActive: (record: Staff, checked: boolean) => void;
  handleImpersonate: (id: number, name: string) => void;
  openStaffDetails: (record: Staff) => void;
  openStaffModal: (record: Staff) => void;
  handleDeleteStaff: (id: number) => void;
  openSendEmailModal?: (record: Staff) => void;
  currentUser: SafeAny;
  onRoleClick?: (roleKey: string) => void;
}

export const getStaffColumns = ({
  currentPage = 1,
  pageSize = 10,
  roles,
  token,
  handleToggleActive,
  handleImpersonate,
  openStaffDetails,
  openStaffModal,
  handleDeleteStaff,
  openSendEmailModal,
  currentUser,
  onRoleClick,
}: StaffColumnsOptions): ColumnsType<Staff> => {
  const columns: ColumnsType<Staff> = [
    {
      title: <TableIndexHeader />,
      key: 'stt',
      width: 55,
      align: 'center' as const,
      render: (_: SafeAny, __: Staff, index: number) => (
        <span className="tabular-nums font-mono text-xs text-slate-400 font-semibold">
          {(currentPage - 1) * pageSize + index + 1}
        </span>
      ),
    },
    {
      title: 'Nhân viên',
      key: 'name',
      render: (_: SafeAny, record: Staff) => {
        const initials = record.displayName
          ? record.displayName
              .split(' ')
              .map((n) => n[0])
              .join('')
              .slice(0, 2)
              .toUpperCase()
          : '??';
        const isOnline = !!(record.lastActiveAt && dayjs().diff(dayjs(record.lastActiveAt), 'minute') < 5);
        return (
          <Space size={10} align="center">
            <Badge dot={isOnline} status="success" offset={[-2, 28]}>
              <Avatar
                src={
                  record.avatarUrl
                    ? record.avatarUrl.replace(
                        /^https?:\/\/(s|api|www)?\.?wingslashes\.com/,
                        'https://cdn.wingslashes.com'
                      )
                    : undefined
                }
                icon={!record.avatarUrl ? <UserOutlined /> : undefined}
                style={{
                  backgroundColor: token.colorPrimary,
                  color: '#000',
                  fontWeight: '600',
                }}
              >
                {initials}
              </Avatar>
            </Badge>
            <div>
              <div className="flex items-center gap-1.5">
                <Text style={{ fontWeight: 600, color: token.colorText }}>{record.displayName}</Text>
                {record.staffCode && (
                  <Tag color="blue" className="text-[10px] leading-4 px-1 m-0 rounded font-semibold">
                    {record.staffCode}
                  </Tag>
                )}
              </div>
              <div className="flex items-center gap-1.5 mt-0.5">
                <Text type="secondary" className="text-xs">
                  {record.username}
                </Text>
                {record.employmentStatus && record.employmentStatus !== 'ACTIVE' && (
                  <Tag
                    color={record.employmentStatus === 'ON_LEAVE' ? 'warning' : 'default'}
                    className="text-[10px] leading-3.5 px-1 m-0"
                  >
                    {record.employmentStatus === 'ON_LEAVE' ? 'Tạm nghỉ' : 'Thôi việc'}
                  </Tag>
                )}
              </div>
            </div>
          </Space>
        );
      },
    },
    {
      title: 'Vai trò',
      dataIndex: 'role',
      key: 'role',
      render: (roleKey: string) => {
        const matched = roles.find((r) => r.key === roleKey);
        return (
          <Tag
            color={matched?.color || 'default'}
            style={{ fontWeight: '500', borderRadius: '4px', cursor: onRoleClick ? 'pointer' : 'default' }}
            onClick={() => onRoleClick?.(roleKey)}
          >
            {matched?.name || roleKey}
          </Tag>
        );
      },
    },
    {
      title: 'Liên hệ',
      key: 'contact',
      render: (_: SafeAny, record: Staff) => (
        <div style={{ fontSize: '13px' }}>
          {record.phone ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <PhoneOutlined style={{ color: '#888' }} />
              <Text>{record.phone}</Text>
              <CopyPhoneButton phone={record.phone} size="xs" />
            </div>
          ) : null}
          {Array.isArray(record.extraPhones) &&
            record.extraPhones.map((extraPhone) => (
              <div key={extraPhone} className="mt-0.5 flex items-center gap-1.5">
                <PhoneOutlined className="text-amber-500" />
                <Text type="secondary" className="text-xs">
                  {extraPhone}
                </Text>
                <CopyPhoneButton phone={extraPhone} size="xs" />
              </div>
            ))}
          {record.email ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                marginTop: record.phone || (record.extraPhones && record.extraPhones.length > 0) ? '4px' : '0',
              }}
            >
              <MailOutlined style={{ color: '#888' }} />
              <Text type="secondary" style={{ fontSize: '12px' }}>
                {record.email}
              </Text>
            </div>
          ) : record.phone || (record.extraPhones && record.extraPhones.length > 0) ? null : (
            <Text type="secondary" italic style={{ fontSize: '12px' }}>
              Chưa cập nhật
            </Text>
          )}
        </div>
      ),
    },
    {
      title: <span style={{ whiteSpace: 'nowrap' }}>Ngày vào làm</span>,
      dataIndex: 'joinedAt',
      key: 'joinedAt',
      width: 118,
      render: (date: string, record: Staff) =>
        date ? (
          <div>
            <Text
              style={{
                display: 'block',
                color: token.colorText,
                fontSize: '13px',
                fontWeight: '500',
                whiteSpace: 'nowrap',
              }}
            >
              {dayjs(date).format('DD/MM/YYYY')}
            </Text>
            <Text type="secondary" className="text-[11px] block tabular-nums font-medium">
              {calculateStaffSeniority(date, record.seniorityOffset || 0).displayFormatted}
            </Text>
          </div>
        ) : (
          <Text type="secondary" italic style={{ fontSize: '12px' }}>
            Chưa thiết lập
          </Text>
        ),
    },
    {
      title: 'Đăng nhập cuối',
      key: 'lastLogin',
      render: (_: SafeAny, record: Staff) => {
        if (!record.lastLoginAt) {
          return (
            <Text type="secondary" italic style={{ fontSize: '12px' }}>
              Chưa đăng nhập
            </Text>
          );
        }

        const lastLogin = dayjs(record.lastLoginAt);
        const now = dayjs();

        let lastLoginStr = '';
        if (lastLogin.isSame(now, 'day')) {
          lastLoginStr = `Hôm nay ${lastLogin.format('HH:mm')}`;
        } else if (lastLogin.isSame(now.subtract(1, 'day'), 'day')) {
          lastLoginStr = `Hôm qua ${lastLogin.format('HH:mm')}`;
        } else {
          lastLoginStr = lastLogin.format('DD/MM/YYYY HH:mm');
        }

        return <Text style={{ fontSize: '13px', fontWeight: '500', color: token.colorText }}>{lastLoginStr}</Text>;
      },
    },
    {
      title: 'Lần cuối online',
      key: 'lastActive',
      render: (_: SafeAny, record: Staff) => {
        if (!record.lastActiveAt) {
          return (
            <Text type="secondary" italic style={{ fontSize: '12px' }}>
              Chưa hoạt động
            </Text>
          );
        }

        const lastActive = dayjs(record.lastActiveAt);
        const now = dayjs();
        const diffMin = now.diff(lastActive, 'minute');
        const isOnline = diffMin < 5;

        if (isOnline) {
          return (
            <Tag color="success" style={{ fontSize: '12px', fontWeight: '500', borderRadius: '4px' }}>
              Đang online
            </Tag>
          );
        }

        let activeStatusText = '';
        if (diffMin < 60) {
          activeStatusText = `${diffMin} phút trước`;
        } else {
          const diffHr = now.diff(lastActive, 'hour');
          if (diffHr < 24) {
            activeStatusText = `${diffHr} giờ trước`;
          } else {
            const diffDay = now.diff(lastActive, 'day');
            activeStatusText = `${diffDay} ngày trước`;
          }
        }

        return <Text style={{ fontSize: '13px', color: token.colorTextDescription }}>{activeStatusText}</Text>;
      },
    },
    {
      title: 'Trạng thái',
      key: 'status',
      width: 150,
      render: (_: SafeAny, record: Staff) => (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', whiteSpace: 'nowrap' }}>
          <Switch checked={record.isActive} onChange={(checked) => handleToggleActive(record, checked)} size="small" />
          <Badge status={record.isActive ? 'success' : 'default'} text={record.isActive ? 'Active' : 'Locked'} />
        </div>
      ),
    },
    {
      title: 'Thao tác',
      key: 'action',
      width: 215,
      render: (_: SafeAny, record: Staff) => {
        const isAdmin = isAdminOrSuperAdminRole(currentUser?.role);
        const isSuperAdmin = isSuperAdminRole(currentUser?.role);
        const isTargetAdmin = isAdminOrSuperAdminRole(record.role);
        const isTargetSuperAdmin = isSuperAdminRole(record.role);
        const canImpersonate =
          isAdmin &&
          record.id !== currentUser?.id &&
          !isTargetSuperAdmin &&
          (!isTargetAdmin || isSuperAdmin) &&
          record.isActive;
        const impersonationLabel = isTargetAdmin
          ? `Super Admin đăng nhập dưới quyền ${record.displayName} (phiên 30 phút)`
          : `Đăng nhập dưới quyền ${record.displayName} (phiên 30 phút)`;
        const emailSentTooltip = record.lastOnboardingEmailSentAt
          ? `Gửi lại email hướng dẫn mOS (Đã gửi lúc: ${dayjs(record.lastOnboardingEmailSentAt).format('DD/MM/YYYY HH:mm')})`
          : 'Gửi email hướng dẫn đăng nhập mOS (Google Sign-In)';

        return (
          <Space size="middle">
            {openSendEmailModal && (
              <Tooltip title={emailSentTooltip}>
                <Button
                  type="text"
                  icon={
                    <Badge dot={!record.lastOnboardingEmailSentAt} color="cyan" offset={[-2, 2]}>
                      <MailOutlined className="text-cyan-500 text-[15px]" />
                    </Badge>
                  }
                  onClick={() => openSendEmailModal(record)}
                />
              </Tooltip>
            )}
            {!record.isActive && (
              <Tooltip title={`Mở khóa tài khoản ${record.displayName}`}>
                <Button
                  type="text"
                  icon={<UnlockOutlined style={{ color: '#10b981', fontSize: '16px' }} />}
                  onClick={() => handleToggleActive(record, true)}
                />
              </Tooltip>
            )}
            {canImpersonate && (
              <Tooltip title={impersonationLabel}>
                <Button
                  type="text"
                  icon={<KeyOutlined style={{ color: '#52c41a' }} />}
                  onClick={() => handleImpersonate(record.id, record.displayName)}
                />
              </Tooltip>
            )}
            <Tooltip title="Xem thông tin chi tiết">
              <Button
                type="text"
                icon={<EyeOutlined style={{ color: 'var(--mos-accent-text)' }} />}
                onClick={() => openStaffDetails(record)}
              />
            </Tooltip>
            <Tooltip title="Chỉnh sửa">
              <Button
                type="text"
                icon={<EditOutlined style={{ color: '#1890ff' }} />}
                onClick={() => openStaffModal(record)}
              />
            </Tooltip>
            <Tooltip title="Xóa nhân viên">
              <Popconfirm
                title="Xóa nhân viên"
                description={`Bạn có chắc chắn muốn xóa nhân viên "${record.displayName}"?`}
                onConfirm={() => handleDeleteStaff(record.id)}
                okText="Xóa"
                cancelText="Hủy"
                okButtonProps={{ danger: true }}
              >
                <Button type="text" icon={<DeleteOutlined style={{ color: '#ff4d4f' }} />} />
              </Popconfirm>
            </Tooltip>
          </Space>
        );
      },
    },
  ];

  if (isAdminOrSuperAdminRole(currentUser?.role)) {
    columns.splice(4, 0, {
      title: 'Lương & Đãi ngộ',
      key: 'salary',
      align: 'right',
      render: (_: SafeAny, record: Staff) => (
        <div style={{ fontSize: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <Text type="secondary" style={{ fontSize: '11px' }}>
              Cứng:{' '}
            </Text>
            <Text className="tabular-nums" style={{ fontWeight: 500, color: token.colorText }}>
              {record.baseSalary !== undefined && record.baseSalary !== null
                ? `${Math.round(record.baseSalary).toLocaleString('vi-VN')} đ`
                : '—'}
            </Text>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <Text type="secondary" style={{ fontSize: '11px' }}>
              Giờ:{' '}
            </Text>
            <Text className="tabular-nums" style={{ fontWeight: 500, color: token.colorText }}>
              {record.hourlyWage !== undefined && record.hourlyWage !== null
                ? `${Math.round(record.hourlyWage).toLocaleString('vi-VN')} đ/h`
                : '—'}
            </Text>
          </div>
        </div>
      ),
    });
  }

  return columns;
};

interface RoleColumnsOptions {
  themeMode: 'light' | 'dark';
  openRoleModal: (record: Role) => void;
  handleDeleteRole: (key: string) => void;
  canManageSuperAdmin: boolean;
}

export const getRoleColumns = ({
  themeMode,
  openRoleModal,
  handleDeleteRole,
  canManageSuperAdmin,
}: RoleColumnsOptions) => {
  return [
    {
      title: 'Vai trò',
      key: 'role',
      render: (_: SafeAny, record: Role) => (
        <Space>
          <Tag color={record.color} style={{ fontWeight: '600', padding: '4px 8px', borderRadius: '4px' }}>
            {record.name}
          </Tag>
          {record.isSystem && (
            <Tooltip title="Vai trò mặc định của hệ thống, không thể xóa">
              <Badge status="processing" text="Hệ thống" style={{ fontSize: '11px', color: '#888' }} />
            </Tooltip>
          )}
        </Space>
      ),
    },
    {
      title: 'Mã (Key)',
      dataIndex: 'key',
      key: 'key',
      render: (key: string) => (
        <code
          style={{
            fontSize: '12px',
            background: themeMode === 'dark' ? '#222' : '#f5f5f5',
            padding: '2px 6px',
            borderRadius: '4px',
          }}
        >
          {key}
        </code>
      ),
    },
    {
      title: 'Quyền hạn (Permissions)',
      key: 'permissions',
      render: (_: SafeAny, record: Role) => (
        <Space wrap size={[4, 8]}>
          {record.viewKPI && (
            <Tag color="blue" bordered={false}>
              Xem KPI cá nhân
            </Tag>
          )}
          {record.viewTeamKPI && (
            <Tag color="purple" bordered={false}>
              Xem KPI nhóm
            </Tag>
          )}
          {record.manageStaff && (
            <Tag color="red" bordered={false}>
              Quản lý nhân sự
            </Tag>
          )}
          {!record.viewKPI && !record.viewTeamKPI && !record.manageStaff && (
            <Text type="secondary" italic style={{ fontSize: '12px' }}>
              Không có quyền đặc biệt
            </Text>
          )}
        </Space>
      ),
    },
    {
      title: 'Mô tả',
      dataIndex: 'description',
      key: 'description',
      render: (desc: string) =>
        desc || (
          <Text type="secondary" italic style={{ fontSize: '12px' }}>
            Không có mô tả
          </Text>
        ),
    },
    {
      title: 'Thao tác',
      key: 'action',
      width: 120,
      render: (_: SafeAny, record: Role) => {
        const mayEdit = record.key !== 'super_admin' || canManageSuperAdmin;
        return (
          <Space size="middle">
            <Tooltip title={mayEdit ? 'Chỉnh sửa vai trò & quyền' : 'Chỉ Super Admin được chỉnh sửa vai trò này'}>
              <Button
                type="text"
                icon={<EditOutlined style={{ color: '#1890ff' }} />}
                onClick={() => openRoleModal(record)}
                disabled={!mayEdit}
              />
            </Tooltip>
            <Tooltip title={record.isSystem ? 'Không thể xóa vai trò mặc định của hệ thống' : 'Xóa vai trò'}>
              <Popconfirm
                title="Xóa vai trò"
                description={`Bạn có chắc chắn muốn xóa vai trò "${record.name}"?`}
                onConfirm={() => handleDeleteRole(record.key)}
                disabled={record.isSystem}
                okText="Xóa"
                cancelText="Hủy"
                okButtonProps={{ danger: true }}
              >
                <Button type="text" danger disabled={record.isSystem} icon={<DeleteOutlined />} />
              </Popconfirm>
            </Tooltip>
          </Space>
        );
      },
    },
  ];
};
