import type { FastifyInstance } from 'fastify';
import type { ActionMosChatMissionRequest, MosChatConversation } from '@mos-lab/shared';
import type { JwtUserPayload } from '../../../middlewares/auth.js';
import { BugReportError } from '../../bug-reports/bug-report.service.js';
import { loadStaffDirectoryCached } from '../chat-staff-directory.service.js';
import { mosChatMediaRoot } from '../chat-file.service.js';
import { prepareChatMission } from './mission-bridge-create.js';

export async function revisionSource(
  fastify: FastifyInstance,
  user: JwtUserPayload,
  reportId: number,
  body: Pick<ActionMosChatMissionRequest, 'conversationId' | 'messageId' | 'taskId' | 'note' | 'feedback'>,
  conversations: MosChatConversation[]
) {
  const conv = conversations.find((c) => c.id === body.conversationId);
  const msg = conv?.messages.find((m) => m.missionId === reportId && (!body.messageId || m.id === body.messageId));
  if (!conv || !msg) throw new BugReportError('Mở lại luồng gốc để duyệt bản chỉnh sửa.', 409);
  const report = await fastify.prisma.crm.crmBugReport.findUnique({
    where: { id: reportId },
    select: {
      title: true,
      description: true,
      triageNote: true,
      sourcePath: true,
      comments: { where: { authorType: 'STAFF' }, orderBy: { id: 'desc' }, take: 8, select: { id: true, body: true } },
    },
  });
  if (!report) throw new BugReportError('Không tìm thấy nhiệm vụ.', 404);
  const prepared = await prepareChatMission(
    fastify,
    user,
    { conversationId: conv.id, messageId: msg.id, title: report.title, note: body.feedback || body.note },
    [{ ...conv, messages: [{ ...msg, missionId: undefined }] }],
    [],
    await loadStaffDirectoryCached(fastify),
    mosChatMediaRoot()
  );
  if (!prepared.source) throw new BugReportError('Cần kiểm tra lại luồng gốc.', 409);
  const source = prepared.source;
  source.identity.push('revision', String(reportId));
  source.text += '\nLịch sử yêu cầu và phản hồi gần nhất:\n' + JSON.stringify(report);
  return source;
}
