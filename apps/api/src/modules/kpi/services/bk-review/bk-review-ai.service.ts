import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type {
  BkReviewAiAnalysis,
  BkReviewAiSource,
  BkReviewGuessComparison,
  BkReviewQaTurn,
  BkReviewStaffMetrics,
  BkReviewTeamMetrics,
  SafeAny,
} from '@mos-lab/shared';
import { AgChatBridgeService } from '../../../ai/ag-chat-bridge.service.js';
import { requestGeminiWithFallback } from '../../../omicall/omicall-coaching.service.js';
import { buildDeterministicStaffAnalysis, buildDeterministicTeamAnalysis } from './bk-review-formulas.js';

export interface AiPromptResult {
  text: string;
  source: BkReviewAiSource;
}

export interface SnapshotAiBundleResult {
  teamAnalysis: BkReviewAiAnalysis;
  staffAnalyses: Map<number, BkReviewAiAnalysis>;
  aiSource: BkReviewAiSource;
}

const WIN_AG_TIMEOUT_MS = 90_000;

function extractJsonBlock(rawText: string): SafeAny | null {
  const cleaned = String(rawText || '')
    .replace(/<thinking>[\s\S]*?<\/thinking>/gi, '')
    .trim();
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : cleaned;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    return null;
  }
  try {
    return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
  } catch {
    return null;
  }
}

export async function runWinAgFirstPrompt(
  fastify: FastifyInstance,
  params: {
    prompt: string;
    title: string;
    timeoutMs?: number;
    winAgRunner?: (prompt: string, title: string, timeoutMs: number) => Promise<string | null>;
    geminiRunner?: (prompt: string) => Promise<string | null>;
  }
): Promise<AiPromptResult | null> {
  const timeoutMs = params.timeoutMs ?? WIN_AG_TIMEOUT_MS;
  const isTestEnv =
    process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST) || Boolean(process.env.JEST_WORKER_ID);

  // 1. Primary Engine: Zorin AG Bridge (local or remote long-poller)
  try {
    if (params.winAgRunner) {
      const customText = await params.winAgRunner(params.prompt, params.title, timeoutMs);
      if (customText && customText.trim()) {
        return { text: customText.trim(), source: 'WIN_AG' };
      }
    } else if (!isTestEnv) {
      if (await AgChatBridgeService.isLocalAgAvailable()) {
        const res = await AgChatBridgeService.executeLocalAgPrompt(undefined, params.prompt, params.title, {
          timeoutMs,
        });
        if (res?.response?.content?.trim()) {
          return { text: res.response.content.trim(), source: 'WIN_AG' };
        }
      } else if (AgChatBridgeService.isRemotePollerActive()) {
        const res = await AgChatBridgeService.enqueueRemoteChatJob(
          undefined,
          params.prompt,
          params.title,
          timeoutMs,
          `bk-review-${crypto.randomUUID().slice(0, 6)}`,
          { scope: 'bk-review', executionTimeoutMs: timeoutMs }
        );
        if (res?.jobId) {
          AgChatBridgeService.markJobDelivered(res.jobId);
        }
        if (res?.response?.content?.trim()) {
          return { text: res.response.content.trim(), source: 'WIN_AG' };
        }
      }
    }
  } catch (err) {
    fastify?.log?.warn?.({ err }, '[BkReviewAI] Zorin AG execution failed or timed out, falling back to Gemini');
  }

  // 2. Fallback Engine: Gemini API
  try {
    if (params.geminiRunner) {
      const gemText = await params.geminiRunner(params.prompt);
      if (gemText && gemText.trim()) {
        return { text: gemText.trim(), source: 'GEMINI_FALLBACK' };
      }
    } else if (!isTestEnv) {
      const geminiApiKey = (process.env.GEMINI_API_KEY || '').trim();
      if (geminiApiKey) {
        const data = await requestGeminiWithFallback(
          fastify,
          geminiApiKey,
          { contents: [{ parts: [{ text: params.prompt }] }] },
          35_000
        );
        const text = String(data?.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
        if (text) {
          return { text, source: 'GEMINI_FALLBACK' };
        }
      }
    }
  } catch (err) {
    fastify?.log?.warn?.({ err }, '[BkReviewAI] Gemini fallback failed');
  }

  return null;
}

function normalizeSolutions(raw: SafeAny, fallback: BkReviewAiAnalysis['solutions']): BkReviewAiAnalysis['solutions'] {
  if (!Array.isArray(raw) || raw.length === 0) return fallback;
  const normalized = raw.slice(0, 3).map((item: SafeAny, idx: number) => ({
    rank: (idx + 1) as 1 | 2 | 3,
    title: String(item?.title || fallback[idx]?.title || `Giải pháp ${idx + 1}`).trim(),
    actionDetail: String(item?.actionDetail || fallback[idx]?.actionDetail || '').trim(),
    whyMatters: String(item?.whyMatters || fallback[idx]?.whyMatters || '').trim(),
    expectedImpact: String(item?.expectedImpact || fallback[idx]?.expectedImpact || '').trim(),
    metricLink: String(item?.metricLink || fallback[idx]?.metricLink || 'KPI Booking').trim(),
  }));
  return normalized.every((s) => s.title && s.actionDetail && s.whyMatters) ? normalized : fallback;
}

export async function generateSnapshotAiAnalysis(
  fastify: FastifyInstance,
  input: {
    title: string;
    periodType: string;
    teamMetrics: BkReviewTeamMetrics;
    staffMetricsList: BkReviewStaffMetrics[];
  }
): Promise<SnapshotAiBundleResult> {
  const fallbackTeam = buildDeterministicTeamAnalysis(input.teamMetrics);
  const fallbackStaffMap = new Map<number, BkReviewAiAnalysis>(
    input.staffMetricsList.map((m) => [m.legacyStaffId, buildDeterministicStaffAnalysis(m)])
  );

  const prompt = `Bạn là Coach BK Idol — Giám đốc Huấn luyện Telesales trẻ trung, truyền lửa và thực chiến tại Wings Lashes.
Hãy phân tích dữ liệu hiệu suất kỳ "${input.title}" (${input.periodType}) của toàn đội và từng bạn BK, bao gồm cả chỉ số mới **Happy Call** (cuộc gọi vui vẻ/hài lòng từ OmiCall AI).

QUY TẮC BẮT BUỘC:
- Chỉ trả lời bằng JSON thuần hợp lệ (không gọi tool, không giải thích ngoài JSON).
- Dùng từ "Chuyên Viên", "bạn", "Idol BK" (TUYỆT ĐỐI KHÔNG dùng từ "thợ").
- Viết ngắn gọn, súc tích, dễ đọc cho các bạn trẻ Gen Z (dưới 2 dòng cho mỗi actionDetail), truyền động lực tích cực, KHÔNG viết dài dòng kiểu báo cáo hành chính.
- Mỗi giải pháp trong "solutions" (3 Quest cho Team & 3 Quest cho từng cá nhân) gồm:
  - "title": Tên Quest ngắn gọn, thu hút (5-9 từ).
  - "actionDetail": 1-2 câu cực gọn chỉ rõ việc làm ngay hôm nay.
  - "whyMatters": 2-3 câu chỉ rõ chuỗi nhân-quả từ chính con số Call, Pickup, Booking, Incoming, Done, Happy Call để các bạn hiểu sâu và tâm phục khẩu phục.
  - "expectedImpact": Huy hiệu tác động cực ngắn (3-6 từ, ví dụ "+12 Booking/tuần" hoặc "Happy Call 13% → 18%").

DỮ LIỆU TEAM:
${JSON.stringify(input.teamMetrics)}

DỮ LIỆU CÁ NHÂN:
${JSON.stringify(
  input.staffMetricsList.map((s) => ({
    legacyStaffId: s.legacyStaffId,
    staffName: s.staffName,
    staffTag: s.staffTag,
    kpiDoneTarget: s.kpiDoneTarget,
    doneActual: s.doneActual,
    incomingCount: s.incomingCount,
    projectedDone: s.projectedDone,
    bookingsNeeded: s.bookingsNeeded,
    workDaysRemaining: s.workDaysRemaining,
    actualCalls: s.actualCalls,
    requiredCallsSoFar: s.requiredCallsSoFar,
    callCompliancePct: s.callCompliancePct,
    actualPickups: s.actualPickups,
    pickupRatePct: s.pickupRatePct,
    actualBookings: s.actualBookings,
    bookingPerDayActual: s.bookingPerDayActual,
    dailyBookingNeededWorkday: s.dailyBookingNeededWorkday,
    bookingPer100Pickup: s.bookingPer100Pickup,
    actualHappyCalls: s.actualHappyCalls,
    requiredHappyCallsSoFar: s.requiredHappyCallsSoFar,
    happyCallCompliancePct: s.happyCallCompliancePct,
    happyCallRateOfPickupPct: s.happyCallRateOfPickupPct,
  }))
)}

SCHEMA JSON TRẢ VỀ:
{
  "teamAnalysis": {
    "summary": "1-2 câu tóm tắt tình hình team",
    "strengths": ["2-3 điểm tốt có số liệu"],
    "improvements": ["2-3 điểm chưa tốt cần cải thiện có số liệu"],
    "solutions": [
      {
        "rank": 1,
        "title": "Tên giải pháp ngắn gọn",
        "actionDetail": "Việc cụ thể phải làm ngay",
        "whyMatters": "Giải thích nhân-quả từ số liệu thực vì sao giải pháp này quyết định KPI",
        "expectedImpact": "Tác động định lượng dự kiến",
        "metricLink": "Chỉ số tác động chính"
      }
    ],
    "teamDailyActions": [
      { "code": "01", "title": "BẢO VỆ INCOMING", "detail": "..." },
      { "code": "02", "title": "TẠO BOOKING MỚI", "detail": "..." },
      { "code": "03", "title": "CHỐT DONE & HAPPY CALL", "detail": "..." }
    ]
  },
  "staffAnalyses": {
    "<legacyStaffId>": {
      "summary": "1 câu tóm tắt",
      "strengths": ["1-2 điểm mạnh với số liệu thực"],
      "improvements": ["1-2 điểm cần cải thiện với số liệu thực"],
      "solutions": [
        { "rank": 1, "title": "...", "actionDetail": "...", "whyMatters": "...", "expectedImpact": "...", "metricLink": "..." }
      ]
    }
  }
}`;

  const aiRes = await runWinAgFirstPrompt(fastify, {
    prompt,
    title: `[BK Review AI] ${input.title}`.slice(0, 60),
    timeoutMs: WIN_AG_TIMEOUT_MS,
  });

  if (!aiRes) {
    return {
      teamAnalysis: fallbackTeam,
      staffAnalyses: fallbackStaffMap,
      aiSource: 'DETERMINISTIC_FALLBACK',
    };
  }

  const parsed = extractJsonBlock(aiRes.text);
  if (!parsed || typeof parsed !== 'object') {
    return {
      teamAnalysis: fallbackTeam,
      staffAnalyses: fallbackStaffMap,
      aiSource: 'DETERMINISTIC_FALLBACK',
    };
  }

  const rawTeam = parsed.teamAnalysis || {};
  const teamAnalysis: BkReviewAiAnalysis = {
    summary: String(rawTeam.summary || fallbackTeam.summary),
    strengths:
      Array.isArray(rawTeam.strengths) && rawTeam.strengths.length > 0
        ? rawTeam.strengths.map(String)
        : fallbackTeam.strengths,
    improvements:
      Array.isArray(rawTeam.improvements) && rawTeam.improvements.length > 0
        ? rawTeam.improvements.map(String)
        : fallbackTeam.improvements,
    solutions: normalizeSolutions(rawTeam.solutions, fallbackTeam.solutions),
    teamDailyActions:
      Array.isArray(rawTeam.teamDailyActions) && rawTeam.teamDailyActions.length >= 3
        ? rawTeam.teamDailyActions.slice(0, 3).map((a: SafeAny, i: number) => ({
            code: String(a?.code || `0${i + 1}`),
            title: String(a?.title || fallbackTeam.teamDailyActions?.[i]?.title || ''),
            detail: String(a?.detail || fallbackTeam.teamDailyActions?.[i]?.detail || ''),
          }))
        : fallbackTeam.teamDailyActions,
  };

  const staffAnalyses = new Map<number, BkReviewAiAnalysis>(fallbackStaffMap);
  const rawStaffMap = parsed.staffAnalyses || {};
  for (const m of input.staffMetricsList) {
    const fallback = fallbackStaffMap.get(m.legacyStaffId)!;
    const rawStaff = rawStaffMap[String(m.legacyStaffId)] || rawStaffMap[m.staffName];
    if (rawStaff && typeof rawStaff === 'object') {
      staffAnalyses.set(m.legacyStaffId, {
        summary: String(rawStaff.summary || fallback.summary),
        strengths:
          Array.isArray(rawStaff.strengths) && rawStaff.strengths.length > 0
            ? rawStaff.strengths.map(String)
            : fallback.strengths,
        improvements:
          Array.isArray(rawStaff.improvements) && rawStaff.improvements.length > 0
            ? rawStaff.improvements.map(String)
            : fallback.improvements,
        solutions: normalizeSolutions(rawStaff.solutions, fallback.solutions),
      });
    }
  }

  return {
    teamAnalysis,
    staffAnalyses,
    aiSource: aiRes.source,
  };
}

export async function generateGuessComparisonCoaching(
  fastify: FastifyInstance,
  params: {
    staffMetrics: BkReviewStaffMetrics;
    aiAnalysis: BkReviewAiAnalysis;
    staffGuessSolutions: string[];
    staffGuessReasoning: string;
  }
): Promise<BkReviewGuessComparison> {
  const prompt = `Bạn là Coach AI Zorin AG của đấu trường BK Idol tại Wings Lashes.
Bạn "${params.staffMetrics.staffName}" vừa tự mở rương đoán chiến lược trước khi xem Quest AI.
Hãy đối chiếu bài đoán của bạn ấy với số liệu thực và 3 Quest chuẩn với giọng Coach trẻ trung, ghi nhận đúng điểm sáng, chỉ nhẹ nhàng điểm mù, và giải thích nhân-quả thuyết phục để bạn ấy hào hứng làm theo!

SỐ LIỆU THỰC TẾ:
${JSON.stringify({
  kpiDoneTarget: params.staffMetrics.kpiDoneTarget,
  doneActual: params.staffMetrics.doneActual,
  incomingCount: params.staffMetrics.incomingCount,
  bookingsNeeded: params.staffMetrics.bookingsNeeded,
  actualCalls: params.staffMetrics.actualCalls,
  callCompliancePct: params.staffMetrics.callCompliancePct,
  actualPickups: params.staffMetrics.actualPickups,
  actualBookings: params.staffMetrics.actualBookings,
  bookingPer100Pickup: params.staffMetrics.bookingPer100Pickup,
  actualHappyCalls: params.staffMetrics.actualHappyCalls,
  happyCallCompliancePct: params.staffMetrics.happyCallCompliancePct,
  happyCallRateOfPickupPct: params.staffMetrics.happyCallRateOfPickupPct,
})}

GIẢI PHÁP NHÂN VIÊN ĐỀ XUẤT:
${JSON.stringify({ solutions: params.staffGuessSolutions, reasoning: params.staffGuessReasoning })}

GIẢI PHÁP CHUẨN CỦA AI:
${JSON.stringify(params.aiAnalysis.solutions)}

TRẢ VỀ JSON THUẦN (không gọi tool, không dùng từ "thợ"):
{
  "alignmentScore": 0-100,
  "verdictLabel": "Đánh giá 3-6 từ (ví dụ: 'Trúng trọng tâm chuyển đổi' hoặc 'Đúng hướng nhưng thiếu kiểm soát Incoming')",
  "matchedPoints": ["1-2 ý nhân viên đoán đúng"],
  "blindSpots": ["1-2 điểm nhân viên bỏ sót theo số liệu"],
  "coachingExplanation": "Đoạn coaching 3-5 câu giải thích rõ vì sao theo số liệu thực"
}`;

  const aiRes = await runWinAgFirstPrompt(fastify, {
    prompt,
    title: `[BK Coaching Đối Chiếu] ${params.staffMetrics.staffName}`,
    timeoutMs: WIN_AG_TIMEOUT_MS,
  });

  const nowIso = new Date().toISOString();
  const parsed = aiRes ? extractJsonBlock(aiRes.text) : null;
  if (parsed && typeof parsed === 'object') {
    return {
      alignmentScore: Math.max(0, Math.min(100, Math.round(Number(parsed.alignmentScore || 75)))),
      verdictLabel: String(parsed.verdictLabel || 'Đã đối chiếu với phân tích AI'),
      matchedPoints: Array.isArray(parsed.matchedPoints) ? parsed.matchedPoints.map(String) : [],
      blindSpots: Array.isArray(parsed.blindSpots) ? parsed.blindSpots.map(String) : [],
      coachingExplanation: String(parsed.coachingExplanation || ''),
      aiSource: aiRes!.source,
      generatedAt: nowIso,
    };
  }

  return {
    alignmentScore: 72,
    verdictLabel: 'Đã ghi nhận hướng cải thiện cá nhân',
    matchedPoints: [
      `Bạn đã chủ động đề xuất ${params.staffGuessSolutions.length} hành động cụ thể dựa trên kết quả hiện tại.`,
    ],
    blindSpots: [
      `Cần gắn chặt mục tiêu với 3 đòn bẩy số liệu: ${params.staffMetrics.bookingsNeeded} Booking cần bổ sung, ${params.staffMetrics.incomingCount} lịch Incoming và ${params.staffMetrics.actualHappyCalls}/${params.staffMetrics.requiredHappyCallsSoFar} Happy Call.`,
    ],
    coachingExplanation: `Hiện bạn đạt ${params.staffMetrics.bookingPer100Pickup} Booking/100 Pickup và ${params.staffMetrics.happyCallCompliancePct}% định mức Happy Call. Khi kết hợp giải pháp bạn tự đề xuất với 3 giải pháp AI (khóa Incoming + nâng chốt lịch từ Pickup + giữ chuẩn Happy Call), hiệu quả chuyển đổi sẽ tăng bền vững mà không phải tăng Call quá sức.`,
    aiSource: 'DETERMINISTIC_FALLBACK',
    generatedAt: nowIso,
  };
}

export async function answerStaffFollowUpQuestion(
  fastify: FastifyInstance,
  params: {
    staffMetrics: BkReviewStaffMetrics;
    aiAnalysis: BkReviewAiAnalysis;
    staffGuessSolutions: string[];
    qaHistory: BkReviewQaTurn[];
    question: string;
  }
): Promise<BkReviewQaTurn> {
  const prompt = `Bạn là Huấn luyện viên AI của đội BK Telesales (Zorin AG).
Nhân viên "${params.staffMetrics.staffName}" đang hỏi thêm để hiểu sâu hơn vì sao phải làm theo giải pháp.
Hãy trả lời ngắn gọn, súc tích (tối đa 160 từ), trực diện vào câu hỏi, viện dẫn đúng con số thực của nhân viên, giọng coaching tôn trọng và thực chiến (không dùng từ "thợ", không gọi tool).

SỐ LIỆU: ${JSON.stringify(params.staffMetrics)}
GIẢI PHÁP AI: ${JSON.stringify(params.aiAnalysis.solutions)}
LỊCH SỬ HỎI ĐÁP: ${JSON.stringify(params.qaHistory.slice(-4))}
CÂU HỎI MỚI: "${params.question}"`;

  const aiRes = await runWinAgFirstPrompt(fastify, {
    prompt,
    title: `[BK Coaching Q&A] ${params.staffMetrics.staffName}`,
    timeoutMs: WIN_AG_TIMEOUT_MS,
  });

  const answerText =
    aiRes?.text ||
    `Với ${params.staffMetrics.actualBookings} Booking từ ${params.staffMetrics.actualPickups} Pickup (${params.staffMetrics.bookingPer100Pickup} Booking/100 Pickup) và ${params.staffMetrics.actualHappyCalls}/${params.staffMetrics.requiredHappyCallsSoFar} Happy Call, ưu tiên cao nhất là kiểm soát chất lượng từng cuộc Pickup và chăm sóc ${params.staffMetrics.incomingCount} lịch Incoming để kéo sát mức ${params.staffMetrics.dailyBookingNeededWorkday} lịch/ngày công.`;

  return {
    id: `qa-${crypto.randomUUID().slice(0, 8)}`,
    question: params.question,
    answer: answerText.replace(/<thinking>[\s\S]*?<\/thinking>/gi, '').trim(),
    aiSource: aiRes?.source || 'DETERMINISTIC_FALLBACK',
    createdAt: new Date().toISOString(),
  };
}
