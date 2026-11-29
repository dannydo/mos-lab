import type { StaffCashAiVerificationResult } from '@mos-lab/shared';

function normalizeDigits(value?: string | null): string {
  return String(value || '').replace(/[^0-9]/g, '');
}

function normalizeToken(value?: string | null): string {
  return String(value || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export function evaluateReceiptOcrMatch(params: {
  extracted: {
    recipientAccountNumber?: string | null;
    recipientBankName?: string | null;
    amountVnd?: number | null;
    transferContent?: string | null;
    transactionRef?: string | null;
    transferTimestamp?: string | null;
    confidence?: number;
    notes?: string;
  };
  expectedAccountNumber: string;
  expectedAmount: number;
  expectedReferenceCode: string;
}): StaffCashAiVerificationResult {
  const { extracted, expectedAccountNumber, expectedAmount, expectedReferenceCode } = params;
  const expectedAcctDigits = normalizeDigits(expectedAccountNumber);
  const actualAcctDigits = normalizeDigits(extracted.recipientAccountNumber);
  const accountMatched =
    Boolean(expectedAcctDigits) &&
    Boolean(actualAcctDigits) &&
    (actualAcctDigits === expectedAcctDigits ||
      actualAcctDigits.endsWith(expectedAcctDigits) ||
      expectedAcctDigits.endsWith(actualAcctDigits));

  const parsedAmount = Math.round(Number(extracted.amountVnd || 0));
  const amountMatched = parsedAmount > 0 && parsedAmount === Math.round(Number(expectedAmount));

  const expectedRefNorm = normalizeToken(expectedReferenceCode);
  const contentNorm = normalizeToken(extracted.transferContent);
  const referenceMatched = Boolean(expectedRefNorm) && contentNorm.includes(expectedRefNorm);

  const txRef = String(extracted.transactionRef || '').trim();
  const transactionRefPresent = txRef.length >= 4;

  const verified = accountMatched && amountMatched && referenceMatched && transactionRefPresent;

  return {
    verified,
    recipientAccountNumber: extracted.recipientAccountNumber || null,
    recipientBankName: extracted.recipientBankName || null,
    amountVnd: parsedAmount > 0 ? parsedAmount : null,
    transferContent: extracted.transferContent || null,
    transactionRef: txRef || null,
    transferTimestamp: extracted.transferTimestamp || null,
    confidence: Number.isFinite(Number(extracted.confidence)) ? Number(extracted.confidence) : undefined,
    notes: extracted.notes,
    checks: {
      accountMatched,
      amountMatched,
      referenceMatched,
      transactionRefPresent,
    },
  };
}

export type GeminiVisionCaller = (params: {
  imageBase64: string;
  mimeType: string;
  prompt: string;
}) => Promise<Record<string, unknown> | null>;

async function defaultCallGeminiVision(params: {
  imageBase64: string;
  mimeType: string;
  prompt: string;
}): Promise<Record<string, unknown> | null> {
  const geminiApiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!geminiApiKey) return null;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiApiKey}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(15_000),
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: params.prompt },
            {
              inline_data: {
                mime_type: params.mimeType,
                data: params.imageBase64,
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!res.ok) {
    throw new Error(`Gemini Vision HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  if (!rawText.trim()) return null;
  return JSON.parse(rawText) as Record<string, unknown>;
}

export async function verifyTransferProofWithGemini(
  params: {
    imageBuffer: Buffer;
    mimeType: string;
    expectedAccountNumber: string;
    expectedAmount: number;
    expectedReferenceCode: string;
  },
  caller?: GeminiVisionCaller
): Promise<StaffCashAiVerificationResult> {
  const prompt = [
    'Bạn là trợ lý kế toán kiểm tra biên lai chuyển khoản ngân hàng Việt Nam.',
    'Hãy đọc chính xác ảnh chụp màn hình chuyển khoản và trả về JSON với đúng các trường sau:',
    '{',
    '  "recipientAccountNumber": string | null,',
    '  "recipientBankName": string | null,',
    '  "amountVnd": number | null (chỉ số nguyên VND, không dấu chấm phẩy),',
    '  "transferContent": string | null (nội dung chuyển khoản nguyên văn),',
    '  "transactionRef": string | null (mã giao dịch / mã FT / số tham chiếu ngân hàng),',
    '  "transferTimestamp": string | null,',
    '  "confidence": number (0..1),',
    '  "notes": string (ghi chú ngắn bằng tiếng Việt nếu ảnh mờ, bị cắt, hoặc thiếu thông tin)',
    '}',
  ].join('\n');

  try {
    const invoke = caller || defaultCallGeminiVision;
    const parsed = await invoke({
      imageBase64: params.imageBuffer.toString('base64'),
      mimeType: params.mimeType,
      prompt,
    });

    if (!parsed) {
      return {
        verified: false,
        fallbackReason: 'GEMINI_UNAVAILABLE',
        notes: 'Chưa cấu hình GEMINI_API_KEY, chuyển Kế toán kiểm tra thủ công.',
        checks: {
          accountMatched: false,
          amountMatched: false,
          referenceMatched: false,
          transactionRefPresent: false,
        },
      };
    }

    return evaluateReceiptOcrMatch({
      extracted: {
        recipientAccountNumber: parsed.recipientAccountNumber as string | null,
        recipientBankName: parsed.recipientBankName as string | null,
        amountVnd: Number(parsed.amountVnd || 0) || null,
        transferContent: parsed.transferContent as string | null,
        transactionRef: parsed.transactionRef as string | null,
        transferTimestamp: parsed.transferTimestamp as string | null,
        confidence: parsed.confidence !== undefined ? Number(parsed.confidence) : undefined,
        notes: parsed.notes ? String(parsed.notes) : undefined,
      },
      expectedAccountNumber: params.expectedAccountNumber,
      expectedAmount: params.expectedAmount,
      expectedReferenceCode: params.expectedReferenceCode,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Gemini OCR error';
    return {
      verified: false,
      fallbackReason: 'GEMINI_ERROR',
      notes: `AI OCR tạm gián đoạn (${message}); chuyển Kế toán đối soát.`,
      checks: {
        accountMatched: false,
        amountMatched: false,
        referenceMatched: false,
        transactionRefPresent: false,
      },
    };
  }
}
