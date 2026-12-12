import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';

export const MAX_CAMPAIGN_ASSET_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_MIME_TYPES = new Map<string, string>([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
  ['application/pdf', 'pdf'],
]);

const EXT_TO_MIME = new Map<string, string>([
  ['jpg', 'image/jpeg'],
  ['png', 'image/png'],
  ['webp', 'image/webp'],
  ['pdf', 'application/pdf'],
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

function validateAssetBuffer(buffer: Buffer, mimeType: string): string {
  const extension = ALLOWED_MIME_TYPES.get(mimeType);
  if (!extension) {
    throw new CcCampaignPosterStorageError('Tệp chỉ hỗ trợ định dạng JPEG, PNG, WebP hoặc PDF.');
  }
  if (buffer.length <= 0 || buffer.length > MAX_CAMPAIGN_ASSET_BYTES) {
    throw new CcCampaignPosterStorageError('Dung lượng tệp tối đa là 10 MB.');
  }

  const isJpeg =
    buffer.length >= 4 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[buffer.length - 2] === 0xff &&
    buffer[buffer.length - 1] === 0xd9;
  const isPng =
    buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const isWebp =
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  const isPdf = buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-';

  if (
    (mimeType === 'image/jpeg' && !isJpeg) ||
    (mimeType === 'image/png' && !isPng) ||
    (mimeType === 'image/webp' && !isWebp) ||
    (mimeType === 'application/pdf' && !isPdf)
  ) {
    throw new CcCampaignPosterStorageError('Nội dung tệp không khớp định dạng khai báo (JPEG/PNG/WebP/PDF).');
  }

  return extension;
}

function decodeBase64Asset(input: { mimeType: string; sizeBytes: number; dataBase64: string }): {
  buffer: Buffer;
  extension: string;
} {
  if (!ALLOWED_MIME_TYPES.has(input.mimeType)) {
    throw new CcCampaignPosterStorageError('Tệp chỉ hỗ trợ định dạng JPEG, PNG, WebP hoặc PDF.');
  }
  if (!Number.isInteger(input.sizeBytes) || input.sizeBytes <= 0 || input.sizeBytes > MAX_CAMPAIGN_ASSET_BYTES) {
    throw new CcCampaignPosterStorageError('Dung lượng tệp phải nhỏ hơn hoặc bằng 10 MB.');
  }

  const encoded = String(input.dataBase64 || '')
    .trim()
    .replace(/^data:(?:image\/(?:jpeg|png|webp)|application\/pdf);base64,/i, '');
  if (
    !encoded ||
    encoded.length > Math.ceil(MAX_CAMPAIGN_ASSET_BYTES * 1.38) ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)
  ) {
    throw new CcCampaignPosterStorageError('Dữ liệu tệp đính kèm không hợp lệ.');
  }

  const buffer = Buffer.from(encoded, 'base64');
  if (buffer.length !== input.sizeBytes) {
    throw new CcCampaignPosterStorageError('Dung lượng tệp không khớp với kích thước thực tế.');
  }

  const extension = validateAssetBuffer(buffer, input.mimeType);
  return { buffer, extension };
}

function resolveSafePosterPath(fileName: string): string {
  const normalized = String(fileName || '').trim();
  if (!/^[a-f0-9-]{36}\.(?:jpg|png|webp|pdf)$/.test(normalized)) {
    throw new CcCampaignPosterStorageError('Tên file lưu trữ không hợp lệ.');
  }
  const root = ccCampaignPosterRoot();
  const target = resolve(root, normalized);
  if (!target.startsWith(`${root}${sep}`)) {
    throw new CcCampaignPosterStorageError('Đường dẫn tệp nằm ngoài kho lưu trữ.');
  }
  return target;
}

export class CcCampaignPosterStorage {
  static async saveBuffer(input: { buffer: Buffer; mimeType: string; fileName?: string }) {
    const extension = validateAssetBuffer(input.buffer, input.mimeType);
    const storedFileName = `${randomUUID()}.${extension}`;
    const target = resolveSafePosterPath(storedFileName);
    await mkdir(resolve(target, '..'), { recursive: true, mode: 0o700 });
    await writeFile(target, input.buffer, { flag: 'wx', mode: 0o600 });
    return {
      storedFileName,
      posterUrl: `/cc/campaigns/posters/${storedFileName}`,
      sizeBytes: input.buffer.length,
      mimeType: input.mimeType,
      originalFileName: input.fileName || storedFileName,
    };
  }

  static async save(input: { mimeType: string; sizeBytes: number; dataBase64: string; fileName?: string }) {
    const { buffer } = decodeBase64Asset(input);
    return this.saveBuffer({ buffer, mimeType: input.mimeType, fileName: input.fileName });
  }

  static async read(fileName: string): Promise<{ buffer: Buffer; contentType: string }> {
    const target = resolveSafePosterPath(fileName);
    const buffer = await readFile(target);
    const ext = fileName.split('.').pop()?.toLowerCase() || 'jpg';
    const contentType = EXT_TO_MIME.get(ext) || 'image/jpeg';
    return { buffer, contentType };
  }

  static async removeByUrl(assetUrl: string | null | undefined): Promise<void> {
    const raw = String(assetUrl || '').trim();
    const prefix = '/cc/campaigns/posters/';
    if (!raw.startsWith(prefix)) return;
    const storedFileName = raw.slice(prefix.length).split('?')[0];
    try {
      const target = resolveSafePosterPath(storedFileName);
      await unlink(target);
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT' || err instanceof CcCampaignPosterStorageError) {
        return;
      }
      throw err;
    }
  }
}
