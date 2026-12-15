import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type {
  SocialAiDraft,
  SocialDraftAngle,
  SocialIntentTier,
  SocialMarketSegment,
  SocialPlatform,
} from '@mos-lab/shared';
import { removeVietnameseTones } from '@mos-lab/shared';
import { AgChatBridgeService } from '../ai/ag-chat-bridge.service.js';

export type SocialAiEngineSource = 'WIN_AG' | 'GEMINI_FALLBACK' | 'DETERMINISTIC';

export interface SocialAiClassificationResult {
  intentTier: SocialIntentTier;
  intentScore: number;
  marketSegment: SocialMarketSegment;
  intentReason: string;
  aiSummary: string;
  aiDrafts: SocialAiDraft[];
  aiSource: SocialAiEngineSource;
}

interface KnowledgeContextBundle {
  coursesText: string;
  playbooksText: string;
  kbSnippets: Array<{
    title: string;
    category: string;
    keywords: string;
    expertAnswer: string;
    softCtaHint: string | null;
  }>;
  loadedAt: number;
}

const KB_CACHE_TTL_MS = 60_000;
let kbCache: KnowledgeContextBundle | null = null;

/**
 * Wings Respectful Language guard: never emit forbidden legacy terms ("thợ", "CV+").
 */
export function sanitizeWingsCopy(text: string): string {
  return text
    .replace(/(?<![\p{L}\p{N}_])thợ\s+nối\s+mi(?![\p{L}\p{N}_])/giu, 'Chuyên Viên Mi')
    .replace(/(?<![\p{L}\p{N}_])thợ\s+kỹ\s+thuật(?![\p{L}\p{N}_])/giu, 'Chuyên Viên Kỹ Thuật')
    .replace(/(?<![\p{L}\p{N}_])thợ\s+cứng(?![\p{L}\p{N}_])/giu, 'Chuyên Viên vững tay nghề')
    .replace(/(?<![\p{L}\p{N}_])thợ\s+lành\s+nghề(?![\p{L}\p{N}_])/giu, 'Nghệ Nhân Mi')
    .replace(/(?<![\p{L}\p{N}_])thợ\s+mi(?![\p{L}\p{N}_])/giu, 'Chuyên Viên Mi')
    .replace(/(?<![\p{L}\p{N}_])thợ(?![\p{L}\p{N}_])/giu, 'Chuyên Viên')
    .trim();
}

const OVERSEAS_KEYWORDS = [
  'viet kieu',
  'dinh cu',
  'di my',
  'sang my',
  'o my',
  'di uc',
  'sang uc',
  'canada',
  'chau au',
  'anh quoc',
  'nhat ban',
  'han quoc',
  'nuoc ngoai',
  'visa',
  'nail mi',
  'lam nghe o nuoc ngoai',
  'bay gap',
  'sap bay',
];

const HOT_LEARN_KEYWORDS = [
  'hoc noi mi',
  'hoc nghe mi',
  'tim cho hoc',
  'hoc o dau',
  'hoc phi',
  'trung tam day',
  'hoc vien',
  'khoa hoc noi mi',
  'day noi mi uy tin',
  'ra nghe nhanh',
  'cam tay chi viec',
  'chuyen nghe',
  'muon hoc mi',
  'co nen hoc noi mi',
  'xin review cho hoc',
  'di nuoc ngoai hoc mi',
];

const WARM_TECH_KEYWORDS = [
  'keo noi mi',
  'bi nhay keo',
  'cay keo',
  'do ben',
  'nhanh rung',
  'tach mi',
  'bet mi',
  'tao fan',
  'fan volume',
  'classic',
  'thiet ke',
  'anime',
  'mega volume',
  'do am phong',
  'kich mi',
  'chieu mi',
  'khach bi cay mat',
];

const NOISE_KEYWORDS = [
  'ban si keo',
  'thanh ly giuong',
  'cho thue cho',
  'tuyen mau mien phi',
  'ban nick',
  'vay von',
  'tuyen dung gap luong',
  'xa kho mi',
  'shop ban mi gia re',
];

export function runDeterministicPreScore(input: { content: string; threadTitle?: string | null }): {
  intentTier: SocialIntentTier;
  intentScore: number;
  marketSegment: SocialMarketSegment;
  intentReason: string;
  matchedTopics: string[];
} {
  const combined = removeVietnameseTones(`${input.threadTitle || ''} ${input.content || ''}`).toLowerCase();

  const isOverseas = OVERSEAS_KEYWORDS.some((kw) => combined.includes(kw));
  const marketSegment: SocialMarketSegment = isOverseas ? 'OVERSEAS_VIET' : 'DOMESTIC';

  const noiseHits = NOISE_KEYWORDS.filter((kw) => combined.includes(kw));
  const hotHits = HOT_LEARN_KEYWORDS.filter((kw) => combined.includes(kw));
  const warmHits = WARM_TECH_KEYWORDS.filter((kw) => combined.includes(kw));
  const hasQuestionCue =
    combined.includes('?') || /\b(hoi|tu van|xin|giup|chia se|co ai|o dau|bao nhieu|nhu nao)\b/.test(combined);

  if (noiseHits.length > 0 && hotHits.length === 0) {
    return {
      intentTier: 'NOISE',
      intentScore: 10,
      marketSegment,
      intentReason: `Tin rao vặt/bán vật tư (${noiseHits[0]}), không phải câu hỏi học nghề.`,
      matchedTopics: [],
    };
  }

  let score = 25;
  if (hotHits.length > 0) score += 45 + Math.min(15, (hotHits.length - 1) * 7);
  if (warmHits.length > 0) score += 25 + Math.min(15, (warmHits.length - 1) * 5);
  if (isOverseas) score += 12;
  if (hasQuestionCue) score += 10;
  score = Math.max(5, Math.min(98, score));

  let intentTier: SocialIntentTier = 'COLD';
  if (score >= 75) intentTier = 'HOT';
  else if (score >= 48) intentTier = 'WARM';
  else if (score < 22) intentTier = 'NOISE';

  const matchedTopics = [...hotHits, ...warmHits].slice(0, 4);
  const reasons: string[] = [];
  if (hotHits.length > 0) reasons.push(`Có ý định tìm hiểu học nghề (${hotHits.slice(0, 2).join(', ')})`);
  if (warmHits.length > 0) reasons.push(`Hỏi chuyên môn kỹ thuật (${warmHits.slice(0, 2).join(', ')})`);
  if (isOverseas) reasons.push('Tệp Việt kiều / sắp định cư nước ngoài');
  if (reasons.length === 0) reasons.push('Thảo luận chung liên quan ngành mi');

  return {
    intentTier,
    intentScore: score,
    marketSegment,
    intentReason: reasons.join(' · '),
    matchedTopics,
  };
}

async function loadKnowledgeBundle(fastify: FastifyInstance): Promise<KnowledgeContextBundle> {
  if (kbCache && Date.now() - kbCache.loadedAt < KB_CACHE_TTL_MS) {
    return kbCache;
  }

  const crm = fastify.prisma?.crm;
  if (!crm) {
    return { coursesText: '', playbooksText: '', kbSnippets: [], loadedAt: Date.now() };
  }

  const [courses, playbooks, kbItems] = await Promise.all([
    crm.crmAcademyCourse?.findMany
      ? crm.crmAcademyCourse.findMany({
          where: { isActive: true },
          take: 10,
          select: { name: true, description: true, market: true, lessonCount: true, lashModelCount: true },
        })
      : Promise.resolve([]),
    crm.crmAcademyPlaybook?.findMany
      ? crm.crmAcademyPlaybook.findMany({
          where: { isActive: true },
          take: 8,
          select: { title: true, content: true, category: true },
        })
      : Promise.resolve([]),
    crm.crmSocialKnowledgeItem?.findMany
      ? crm.crmSocialKnowledgeItem.findMany({
          where: { isActive: true },
          take: 25,
          select: { title: true, category: true, keywords: true, expertAnswer: true, softCtaHint: true },
        })
      : Promise.resolve([]),
  ]);

  const coursesText = courses
    .map((c) =>
      `- ${c.name} (${c.market}, ${c.lessonCount} buổi, ${c.lashModelCount} mẫu thật): ${c.description || ''}`.trim()
    )
    .join('\n');
  const playbooksText = playbooks.map((p) => `- [${p.category}] ${p.title}: ${p.content.slice(0, 240)}`).join('\n');

  kbCache = {
    coursesText: sanitizeWingsCopy(coursesText),
    playbooksText: sanitizeWingsCopy(playbooksText),
    kbSnippets: kbItems.map((item) => ({
      ...item,
      expertAnswer: sanitizeWingsCopy(item.expertAnswer),
      softCtaHint: item.softCtaHint ? sanitizeWingsCopy(item.softCtaHint) : null,
    })),
    loadedAt: Date.now(),
  };
  return kbCache;
}

export function invalidateSocialKnowledgeCache(): void {
  kbCache = null;
}

function findBestKbSnippet(
  combinedNormalized: string,
  snippets: KnowledgeContextBundle['kbSnippets']
): KnowledgeContextBundle['kbSnippets'][number] | null {
  let best: { score: number; item: KnowledgeContextBundle['kbSnippets'][number] } | null = null;
  for (const item of snippets) {
    const kws = removeVietnameseTones(item.keywords || item.title)
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const hits = kws.filter((kw) => combinedNormalized.includes(kw)).length;
    if (hits > 0 && (!best || hits > best.score)) {
      best = { score: hits, item };
    }
  }
  return best?.item || snippets[0] || null;
}

export function buildDeterministicDrafts(input: {
  content: string;
  marketSegment: SocialMarketSegment;
  intentTier: SocialIntentTier;
  kbSnippet?: KnowledgeContextBundle['kbSnippets'][number] | null;
}): SocialAiDraft[] {
  const isOverseas = input.marketSegment === 'OVERSEAS_VIET';
  const kbBody = input.kbSnippet?.expertAnswer
    ? input.kbSnippet.expertAnswer
    : isOverseas
      ? 'Với bạn chuẩn bị đi nước ngoài, điều quan trọng nhất khi học mi là nắm vững tỷ lệ pha keo theo độ ẩm từng vùng khí hậu, kỹ thuật tách mi chuẩn từng sợi không dính chân và thực hành trên mẫu thật nhiều để qua đó tự tin làm cho khách Tây ngay.'
      : 'Để giữ độ bền mi 4-6 tuần và không bị cộm ngứa, bạn nên kiểm soát 3 điểm: làm sạch chân mi bằng bọt vệ sinh không dầu, canh điểm rơi keo cách chân mi 0.5-1mm và chọn độ ẩm phòng lý tưởng 45-55% khi thao tác.';

  const ctaHint =
    input.kbSnippet?.softCtaHint ||
    (isOverseas
      ? 'Nếu bạn cần tài liệu lộ trình học cấp tốc trước ngày bay và bảng so sánh khí hậu nước ngoài, mình gửi riêng cho bạn tham khảo nhé.'
      : 'Nếu bạn đang vướng ở bước canh keo hay chọn khóa học bài bản để ra nghề vững, nhắn mình gửi bộ checklist kỹ thuật miễn phí nhé.');

  return [
    {
      angle: 'EXPERT',
      label: 'Chuyên gia chia sẻ',
      content: sanitizeWingsCopy(
        `Chào bạn, góp ý góc nhìn chuyên môn cho câu hỏi của bạn nè: ${kbBody} Bạn thử kiểm tra lại phần vệ sinh mi thật và tốc độ đặt sợi xem có cải thiện ngay không nhé.`
      ),
      safetyNote: 'An toàn tuyệt đối trong Group kín: chia sẻ giá trị thuần túy, không chèn link hay SĐT.',
    },
    {
      angle: 'SEEDING',
      label: 'Seeding đồng cảm',
      content: sanitizeWingsCopy(
        isOverseas
          ? `Trước mình cũng lo y chang bạn lúc chuẩn bị đi nước ngoài, sợ học xong qua đó làm không quen tay. Sau tìm hiểu kỹ chỗ đào tạo theo chuẩn Chuyên Viên thực chiến, được kèm 1-1 trên mẫu thật và hướng dẫn cách xử lý keo theo thời tiết lạnh nên sang đây tự tin hẳn. ${kbBody}`
          : `Hồi mới vào nghề mình cũng gặp đúng lỗi này luôn á. Sau được các giảng viên chia sẻ lại cách kiểm soát độ ẩm và đặt gốc sợi chuẩn Chuyên Viên mới thấy nhẹ nhàng hẳn: ${kbBody}`
      ),
      safetyNote: 'Văn phong người đi trước chia sẻ trải nghiệm, không nhắc tên thương hiệu lộ liễu ở comment đầu.',
    },
    {
      angle: 'SOFT_DM',
      label: 'Mở lời kéo Inbox',
      content: sanitizeWingsCopy(
        `${kbBody} ${ctaHint} (Mình có soạn sẵn video/note hướng dẫn chi tiết cho người mới và Chuyên Viên nâng cao, bạn cần cứ rep comment mình gửi qua tin nhắn nhé!)`
      ),
      safetyNote: 'Kéo người hỏi chủ động nhắn tin trước để chuyển thành Lead, tránh bị tính là spam.',
    },
  ];
}

function safeParseJsonObject(raw: string): Record<string, unknown> | null {
  try {
    const withoutThinking = raw.replace(/<thinking>[\s\S]*?<\/thinking>/gi, '').trim();
    const fenced = withoutThinking.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const candidate = (fenced ? fenced[1] : withoutThinking).trim();
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
      return null;
    }
    const parsed = JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export interface AnalyzeSocialQuestionInput {
  platform: SocialPlatform;
  threadTitle?: string | null;
  content: string;
  authorName?: string | null;
  forceDrafts?: boolean;
  timeoutMs?: number;
  winAgRunner?: (prompt: string, title: string, timeoutMs: number) => Promise<string | null>;
  geminiRunner?: (prompt: string) => Promise<string | null>;
}

export async function buildDeterministicSocialClassification(
  fastify: FastifyInstance,
  input: Pick<AnalyzeSocialQuestionInput, 'threadTitle' | 'content' | 'forceDrafts'>,
  precomputed?: {
    pre?: ReturnType<typeof runDeterministicPreScore>;
    matchedSnippet?: KnowledgeContextBundle['kbSnippets'][number] | null;
  }
): Promise<SocialAiClassificationResult> {
  const pre = precomputed?.pre ?? runDeterministicPreScore({ content: input.content, threadTitle: input.threadTitle });
  let matchedSnippet = precomputed?.matchedSnippet;
  if (matchedSnippet === undefined) {
    const kb = await loadKnowledgeBundle(fastify);
    const combinedNorm = removeVietnameseTones(`${input.threadTitle || ''} ${input.content}`).toLowerCase();
    matchedSnippet = findBestKbSnippet(combinedNorm, kb.kbSnippets);
  }

  return {
    intentTier: pre.intentTier,
    intentScore: pre.intentScore,
    marketSegment: pre.marketSegment,
    intentReason: pre.intentReason,
    aiSummary: sanitizeWingsCopy(
      pre.intentTier === 'HOT'
        ? `Nhu cầu tìm hiểu học nghề nối mi cao (${pre.marketSegment === 'OVERSEAS_VIET' ? 'tệp Việt kiều/sắp định cư' : 'trong nước'}). Nên phản hồi nhanh trong 15 phút.`
        : `Câu hỏi về kỹ thuật/kinh nghiệm nối mi. Nên trả lời giá trị chuyên môn để tạo uy tín và kéo inbox.`
    ),
    aiDrafts:
      pre.intentTier === 'NOISE' && !input.forceDrafts
        ? []
        : buildDeterministicDrafts({
            content: input.content,
            marketSegment: pre.marketSegment,
            intentTier: pre.intentTier,
            kbSnippet: matchedSnippet,
          }),
    aiSource: 'DETERMINISTIC',
  };
}

async function runWinAgFirstSocialPrompt(
  fastify: FastifyInstance,
  params: {
    prompt: string;
    title: string;
    timeoutMs: number;
    winAgRunner?: (prompt: string, title: string, timeoutMs: number) => Promise<string | null>;
    geminiRunner?: (prompt: string) => Promise<string | null>;
  }
): Promise<{ parsed: Record<string, unknown>; aiSource: SocialAiEngineSource } | null> {
  const isTestEnv =
    process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST) || Boolean(process.env.JEST_WORKER_ID);

  // 1. Primary Engine: Zorin AG Bridge (local LS or remote Zorin AG poller)
  try {
    let winAgRaw: string | null = null;
    if (params.winAgRunner) {
      winAgRaw = await params.winAgRunner(params.prompt, params.title, params.timeoutMs);
    } else if (!isTestEnv) {
      if (await AgChatBridgeService.isLocalAgAvailable()) {
        const res = await AgChatBridgeService.executeLocalAgPrompt(undefined, params.prompt, params.title, {
          timeoutMs: params.timeoutMs,
        });
        winAgRaw = res?.response?.content || null;
      } else if (AgChatBridgeService.isRemotePollerActive()) {
        const res = await AgChatBridgeService.enqueueRemoteChatJob(
          undefined,
          params.prompt,
          params.title,
          params.timeoutMs,
          `social-radar-${crypto.randomUUID().slice(0, 8)}`,
          { scope: 'academy-social', executionTimeoutMs: params.timeoutMs }
        );
        if (res?.jobId) {
          AgChatBridgeService.markJobDelivered(res.jobId);
        }
        winAgRaw = res?.response?.content || null;
      }
    }

    if (winAgRaw && winAgRaw.trim()) {
      const parsed = safeParseJsonObject(winAgRaw);
      if (parsed) {
        return { parsed, aiSource: 'WIN_AG' };
      }
    }
    if (params.winAgRunner || (!isTestEnv && AgChatBridgeService.isRemotePollerActive())) {
      fastify?.log?.warn?.(
        '[AcademySocialAI] Zorin AG failed or returned invalid JSON, falling back to Gemini 2.5 Flash'
      );
    }
  } catch (err) {
    fastify?.log?.warn?.(
      { err },
      '[AcademySocialAI] Zorin AG execution failed or timed out, falling back to Gemini 2.5 Flash'
    );
  }

  // 2. Secondary Fallback Engine: Gemini 2.5 Flash
  try {
    let geminiRaw: string | null = null;
    if (params.geminiRunner) {
      geminiRaw = await params.geminiRunner(params.prompt);
    } else if (!isTestEnv) {
      const geminiApiKey = process.env.GEMINI_API_KEY?.trim();
      if (geminiApiKey) {
        const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiApiKey}`;
        const res = await fetch(geminiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: params.prompt }] }],
            generationConfig: { temperature: 0.4, maxOutputTokens: 1400 },
          }),
          signal: AbortSignal.timeout(12_000),
        });
        if (res.ok) {
          const json = (await res.json()) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          geminiRaw = json.candidates?.[0]?.content?.parts?.[0]?.text || null;
        }
      }
    }

    if (geminiRaw && geminiRaw.trim()) {
      const parsed = safeParseJsonObject(geminiRaw);
      if (parsed) {
        return { parsed, aiSource: 'GEMINI_FALLBACK' };
      }
    }
  } catch (err) {
    fastify?.log?.warn?.(
      { err },
      '[AcademySocialAI] Gemini 2.5 Flash fallback failed, falling back to deterministic KB'
    );
  }

  return null;
}

export async function analyzeSocialQuestionWithAi(
  fastify: FastifyInstance,
  input: AnalyzeSocialQuestionInput
): Promise<SocialAiClassificationResult> {
  const pre = runDeterministicPreScore({ content: input.content, threadTitle: input.threadTitle });
  const kb = await loadKnowledgeBundle(fastify);
  const combinedNorm = removeVietnameseTones(`${input.threadTitle || ''} ${input.content}`).toLowerCase();
  const matchedSnippet = findBestKbSnippet(combinedNorm, kb.kbSnippets);

  if (pre.intentTier !== 'NOISE' || input.forceDrafts) {
    const prompt = `Bạn là trợ lý chuyên môn đào tạo nối mi của Wings Academy.
Phân tích bài đăng/bình luận sau trên nền tảng ${input.platform}:
Tiêu đề: ${input.threadTitle || '(không có)'}
Nội dung: ${input.content.slice(0, 1500)}

Kho kiến thức Wings Academy hiện có:
${kb.coursesText ? `Khóa học:\n${kb.coursesText}\n` : ''}
${kb.playbooksText ? `Playbook tư vấn:\n${kb.playbooksText}\n` : ''}
${matchedSnippet ? `Chủ đề kỹ thuật khớp nhất (${matchedSnippet.title}): ${matchedSnippet.expertAnswer}\n` : ''}

QUY TẮC BẮT BUỘC:
1. Trả về đúng 1 JSON object hợp lệ (không markdown giải thích ngoài JSON), cấu trúc:
{
  "intentTier": "HOT" | "WARM" | "COLD" | "NOISE",
  "intentScore": số nguyên 0-100,
  "marketSegment": "DOMESTIC" | "OVERSEAS_VIET",
  "intentReason": "1 câu giải thích ngắn bằng tiếng Việt",
  "aiSummary": "Tóm tắt nhu cầu người hỏi trong 1-2 câu",
  "drafts": [
    { "angle": "EXPERT", "label": "Chuyên gia chia sẻ", "content": "...", "safetyNote": "..." },
    { "angle": "SEEDING", "label": "Seeding đồng cảm", "content": "...", "safetyNote": "..." },
    { "angle": "SOFT_DM", "label": "Mở lời kéo Inbox", "content": "...", "safetyNote": "..." }
  ]
}
2. Văn phong bình luận phải trao giá trị chuyên môn thật trước, tự nhiên, lịch sự để KHÔNG BỊ Admin Group xóa bài (không spam số điện thoại, không rao giá trực tiếp ở comment công khai).
3. TUYỆT ĐỐI KHÔNG dùng từ "thợ" hay "thợ mi" — luôn dùng "Chuyên Viên", "Chuyên Viên Mi", "Nghệ Nhân Mi", "học viên".
4. TUYỆT ĐỐI KHÔNG gọi bất kỳ tool nào (read_file, run_command, search_code, speak...). Hãy trả lời NGAY ở lượt đầu tiên bằng DUY NHẤT 1 JSON object hợp lệ (không giải thích ngoài JSON).`;

    const timeoutMs = input.timeoutMs ?? (input.forceDrafts ? 45_000 : 35_000);
    const title = `[Social Radar AI] ${input.platform}: ${(input.threadTitle || input.content).slice(0, 48)}`;
    const engineResult = await runWinAgFirstSocialPrompt(fastify, {
      prompt,
      title,
      timeoutMs,
      winAgRunner: input.winAgRunner,
      geminiRunner: input.geminiRunner,
    });

    if (engineResult) {
      const { parsed, aiSource } = engineResult;
      const validTiers = new Set<SocialIntentTier>(['HOT', 'WARM', 'COLD', 'NOISE']);
      const validSegs = new Set<SocialMarketSegment>(['DOMESTIC', 'OVERSEAS_VIET']);
      const validAngles = new Set<SocialDraftAngle>(['EXPERT', 'SEEDING', 'SOFT_DM']);

      const intentTier = validTiers.has(parsed.intentTier as SocialIntentTier)
        ? (parsed.intentTier as SocialIntentTier)
        : pre.intentTier;
      const intentScore =
        typeof parsed.intentScore === 'number' && Number.isFinite(parsed.intentScore)
          ? Math.max(0, Math.min(100, Math.round(parsed.intentScore)))
          : pre.intentScore;
      const marketSegment = validSegs.has(parsed.marketSegment as SocialMarketSegment)
        ? (parsed.marketSegment as SocialMarketSegment)
        : pre.marketSegment;

      const parsedDrafts = Array.isArray(parsed.drafts)
        ? parsed.drafts
            .filter((d): d is Record<string, unknown> =>
              Boolean(
                d && typeof d === 'object' && validAngles.has((d as Record<string, unknown>).angle as SocialDraftAngle)
              )
            )
            .map((d) => ({
              angle: d.angle as SocialDraftAngle,
              label: sanitizeWingsCopy(String(d.label || d.angle)),
              content: sanitizeWingsCopy(String(d.content || '')),
              safetyNote: sanitizeWingsCopy(String(d.safetyNote || 'Chia sẻ chuyên môn tự nhiên, an toàn Group.')),
            }))
            .filter((d) => d.content.length > 0)
        : [];

      const fallbackDrafts = buildDeterministicDrafts({
        content: input.content,
        marketSegment,
        intentTier,
        kbSnippet: matchedSnippet,
      });

      return {
        intentTier,
        intentScore,
        marketSegment,
        intentReason: sanitizeWingsCopy(String(parsed.intentReason || pre.intentReason)),
        aiSummary: sanitizeWingsCopy(
          String(
            parsed.aiSummary ||
              `Người hỏi về chủ đề nối mi (${marketSegment === 'OVERSEAS_VIET' ? 'Việt kiều/Nước ngoài' : 'Trong nước'}).`
          )
        ),
        aiDrafts: parsedDrafts.length >= 2 ? parsedDrafts : fallbackDrafts,
        aiSource,
      };
    }
  }

  return buildDeterministicSocialClassification(fastify, input, { pre, matchedSnippet });
}
