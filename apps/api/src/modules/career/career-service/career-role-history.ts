import type { CareerRole } from '@mos-lab/shared';
import type { Prisma } from '../../../generated/crm-client/index.js';
import { resolveNextTargetRole } from './career-helpers.js';

export async function recordCareerRole(
  tx: Prisma.TransactionClient,
  staffId: number,
  newRole: CareerRole,
  actorStaffId: number,
  status = newRole === 'CV' ? 'IN_PROGRESS' : 'PROMOTED'
) {
  const staff = await tx.crmStaff.findUniqueOrThrow({
    where: { id: staffId },
    select: { role: true, careerProgression: true },
  });
  const previous = staff.careerProgression;
  const now = new Date();
  const data = {
    currentRole: newRole,
    targetRole: resolveNextTargetRole(newRole),
    status,
    promotedAt: now,
    promotedBy: actorStaffId,
  };
  await tx.crmCareerProgression.upsert({
    where: { staffId },
    create: { staffId, ...data },
    update: data,
  });
  const role = newRole.toLowerCase();
  await tx.crmStaff.update({ where: { id: staffId }, data: { role } });

  // Preserve the last dated progression when upgrading from the single-row history.
  if (
    previous?.promotedAt &&
    !(await tx.crmStaffAudit.findFirst({
      where: { staffId, fieldName: 'role', createdAt: previous.promotedAt },
      select: { id: true },
    }))
  ) {
    await tx.crmStaffAudit.create({
      data: {
        staffId,
        fieldName: 'role',
        action: 'CAREER_BASELINE',
        newValue: previous.currentRole.toLowerCase(),
        createdAt: previous.promotedAt,
      },
    });
  }
  await tx.crmStaffAudit.create({
    data: {
      staffId,
      actorStaffId,
      fieldName: 'role',
      action: 'CAREER_ROLE',
      oldValue: staff.role,
      newValue: role,
      createdAt: now,
    },
  });
}
