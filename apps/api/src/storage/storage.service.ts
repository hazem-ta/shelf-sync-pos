import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Adapter, Files } from 'files-sdk';
import { loadEnv } from '../config/env';

async function loadEsm<T>(specifier: string): Promise<T> {
  if (process.env.VITEST) {
    return (await import(/* @vite-ignore */ specifier)) as T;
  }
  const importer = new Function('s', 'return import(s)') as (
    s: string,
  ) => Promise<T>;
  return importer(specifier);
}

export const STORAGE_ADAPTER = Symbol('STORAGE_ADAPTER');

export type StorageAssetPurpose = 'logos' | 'products';

const MAX_ASSET_BYTES = 2 * 1024 * 1024; // 2 MB
const PRESIGNED_URL_TTL_MS = 45 * 60 * 1000; // 45 minutes (signed for 60m)
const PRESIGNED_URL_CACHE_MAX = 2000;
const TENANT_OBJECT_KEY_PATTERN =
  /^tenants\/([^/]+)\/(logos|products)\/([a-zA-Z0-9._-]+)$/;

type DetectedImageType = {
  ext: 'png' | 'jpg' | 'webp';
  contentType: 'image/png' | 'image/jpeg' | 'image/webp';
};

function detectImageType(buffer: Buffer): DetectedImageType | null {
  if (buffer.length < 12) {
    return null;
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: 'png', contentType: 'image/png' };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: 'jpg', contentType: 'image/jpeg' };
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', contentType: 'image/webp' };
  }

  return null;
}

@Injectable()
export class StorageService {
  private filesPromise: Promise<Files> | null = null;
  private readonly presignedUrlCache = new Map<
    string,
    { url: string; expiresAt: number }
  >();
  private readonly bucket: string;
  private readonly configured: boolean;

  constructor(
    @Optional()
    @Inject(STORAGE_ADAPTER)
    private readonly injectedAdapter?: Adapter,
  ) {
    const env = loadEnv();
    this.bucket = env.NEON_STORAGE_BUCKET || 'pos-assets';
    this.configured = Boolean(
      injectedAdapter ||
        (env.AWS_ACCESS_KEY_ID &&
          env.AWS_SECRET_ACCESS_KEY &&
          env.AWS_ENDPOINT_URL_S3),
    );
  }

  isConfigured(): boolean {
    return this.configured;
  }

  private async getFilesClient(): Promise<Files | null> {
    if (!this.configured) {
      return null;
    }

    if (!this.filesPromise) {
      this.filesPromise = (async () => {
        const filesMod = await loadEsm<{
          Files: new (opts: { adapter: Adapter }) => Files;
        }>('files-sdk');

        if (this.injectedAdapter) {
          return new filesMod.Files({ adapter: this.injectedAdapter });
        }

        const env = loadEnv();
        const neonMod = await loadEsm<{
          neon: (opts: {
            bucket: string;
            endpoint?: string;
            region?: string;
            accessKeyId?: string;
            secretAccessKey?: string;
          }) => Adapter;
        }>('files-sdk/neon');

        const adapter = neonMod.neon({
          bucket: this.bucket,
          endpoint: env.AWS_ENDPOINT_URL_S3,
          region: env.AWS_REGION,
          accessKeyId: env.AWS_ACCESS_KEY_ID,
          secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
        });

        return new filesMod.Files({ adapter });
      })().catch((err) => {
        this.filesPromise = null;
        throw err;
      });
    }

    return this.filesPromise;
  }

  assertKeyBelongsToTenant(
    tenantId: string,
    objectKey: string,
    purpose?: StorageAssetPurpose,
  ): void {
    const match = objectKey ? TENANT_OBJECT_KEY_PATTERN.exec(objectKey) : null;
    if (
      !match ||
      match[1] !== tenantId ||
      (purpose && match[2] !== purpose) ||
      match[3]?.includes('..')
    ) {
      throw new ForbiddenException('لا يمكن الوصول إلى ملف خارج نطاق المتجر');
    }
  }

  async uploadImage(
    tenantId: string,
    purpose: StorageAssetPurpose,
    buffer: Buffer,
  ): Promise<{ objectKey: string; url: string | null; contentType: string }> {
    if (!buffer || buffer.length === 0) {
      throw new BadRequestException('الملف المرفوع فارغ');
    }

    if (buffer.length > MAX_ASSET_BYTES) {
      throw new BadRequestException(
        'حجم الصورة يتجاوز الحد الأقصى المسموح به (2 ميجابايت)',
      );
    }

    const detected = detectImageType(buffer);
    if (!detected) {
      throw new BadRequestException(
        'نوع الصورة غير مدعوم. يُسمح فقط بصور PNG أو JPEG أو WebP',
      );
    }

    const client = await this.getFilesClient();
    if (!client) {
      throw new ServiceUnavailableException(
        'خدمة تخزين الملفات (Neon Object Storage) غير مهيأة حالياً',
      );
    }

    const objectKey = `tenants/${tenantId}/${purpose}/${randomUUID()}.${detected.ext}`;
    await client.upload(objectKey, new Uint8Array(buffer), {
      contentType: detected.contentType,
      cacheControl: 'public, max-age=31536000, immutable',
    });

    const url = await this.getPresignedUrl(tenantId, objectKey);
    return {
      objectKey,
      url,
      contentType: detected.contentType,
    };
  }

  async getPresignedUrl(
    tenantId: string,
    objectKey: string | null | undefined,
  ): Promise<string | null> {
    if (!objectKey) {
      return null;
    }

    this.assertKeyBelongsToTenant(tenantId, objectKey);

    const cacheKey = `${tenantId}:${objectKey}`;
    const now = Date.now();
    const cached = this.presignedUrlCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return cached.url;
    }

    const client = await this.getFilesClient();
    if (!client) {
      return null;
    }

    const url = await client.url(objectKey, { expiresIn: 3600 });
    if (this.presignedUrlCache.size >= PRESIGNED_URL_CACHE_MAX) {
      const oldestKey = this.presignedUrlCache.keys().next().value;
      if (oldestKey !== undefined) {
        this.presignedUrlCache.delete(oldestKey);
      }
    }
    this.presignedUrlCache.set(cacheKey, {
      url,
      expiresAt: now + PRESIGNED_URL_TTL_MS,
    });
    return url;
  }
}
