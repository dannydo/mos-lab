import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';

const MAX_POSTER_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Map<string, string>([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
]);

export class CcCampaignPosterStorageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CcCampaignPosterStorageError';
  }
}

function workspaceRoot(): string {
  const cwd = process.cwd();
  return cwd.endsWith(`${sep}apps${sep}api`) ? resolve(cwd, '..', '..') : cwd;
}

export function ccCampaignPosterRoot(): string {
  const configured = String(process.env.CC_CAMPAIGN_POSTER_DIR || '').trim();
  if (configured) return resolve(configured);
  if (process.env.NODE_ENV === 'production') return '/home/web/mos-data/cc-campaign-posters';
  return resolve(workspaceRoot(), 'scratch', 'cc-campaign-posters');
}

function decodePosterImage(input: { mimeType: string; sizeBytes: number; dataBase64: string }): {
  buffer: Buffer;
  extension: string;
} {
  const extension = ALLOWED_MIME_TYPES.get(input.mimeType);
  if (!extension) {
    throw new CcCampaignPosterStorageError('Poster chỉ hỗ trợ định dạng JPEG, PNG hoặc WebP.');
  }
  if (!Number.isInteger(input.sizeBytes) || input.sizeBytes <= 0 || input.sizeBytes > MAX_POSTER_BYTES) {
    throw new CcCampaignPosterStorageError('Poster phải nhỏ hơn hoặc bằng 5 MB.');
  }

  const encoded = String(input.dataBase64 || '')
    .trim()
    .replace(/^data:image\/(?:jpeg|png|webp);base64,/i, '');
  if (!encoded || encoded.length > Math.ceil(MAX_POSTER_BYTES * 1.38) || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
    throw new CcCampaignPosterStorageError('Dữ liệu ảnh poster không hợp lệ.');
  }

  const buffer = Buffer.from(encoded, 'base64');
  if (buffer.length !== input.sizeBytes) {
    throw new CcCampaignPosterStorageError('Dung lượng ảnh poster không khớp.');
  }

  const isJpeg =
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[buffer.length - 2] === 0xff &&
    buffer[buffer.length - 1] === 0xd9;
  const isPng = buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const isWebp =
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP';

  if (
    (input.mimeType === 'image/jpeg' && !isJpeg) ||
    (input.mimeType === 'image/png' && !isPng) ||
    (input.mimeType === 'image/webp' && !isWebp)
  ) {
    throw new CcCampaignPosterStorageError('Nội dung file không khớp định dạng ảnh poster.');
  }

  return { buffer, extension };
}

function resolveSafePosterPath(fileName: string): string {
  const normalized = String(fileName || '').trim();
  if (!/^[a-f0-9-]{36}\.(?:jpg|png|webp)$/.test(normalized)) {
    throw new CcCampaignPosterStorageError('Tên file poster không hợp lệ.');
  }
  const root = ccCampaignPosterRoot();
  const target = resolve(root, normalized);
  if (!target.startsWith(`${root}${sep}`)) {
    throw new CcCampaignPosterStorageError('Đường dẫn poster nằm ngoài kho lưu trữ.');
  }
  return target;
}

export class CcCampaignPosterStorage {
  static async save(input: { mimeType: string; sizeBytes: number; dataBase64: string; fileName?: string }) {
    const { buffer, extension } = decodePosterImage(input);
    const storedFileName = `${randomUUID()}.${extension}`;
    const target = resolveSafePosterPath(storedFileName);
    await mkdir(resolve(target, '..'), { recursive: true, mode: 0o700 });
    await writeFile(target, buffer, { flag: 'wx', mode: 0o600 });
    return {
      storedFileName,
      posterUrl: `/cc/campaigns/posters/${storedFileName}`,
      sizeBytes: buffer.length,
      mimeType: input.mimeType,
    };
  }

  static async read(fileName: string): Promise<{ buffer: Buffer; contentType: string }> {
    const target = resolveSafePosterPath(fileName);
    const buffer = await readFile(target);
    const ext = fileName.split('.').pop()?.toLowerCase();
    const contentType = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
    return { buffer, contentType };
  }
}
