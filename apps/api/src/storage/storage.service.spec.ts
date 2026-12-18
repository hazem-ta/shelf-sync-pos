import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { Adapter } from 'files-sdk';
import { describe, expect, it, vi } from 'vitest';
import { StorageService } from './storage.service';

function createMockAdapter(): Adapter {
  const store = new Map<string, Uint8Array>();
  return {
    name: 'mock-neon',
    raw: {},
    capabilities: {
      cacheControl: true,
      signedUrl: {
        supported: true,
        expiry: 'exact',
      },
    },
    upload: vi.fn(async (key, body, opts) => {
      const bytes =
        body instanceof Uint8Array
          ? body
          : new Uint8Array(await (body as Blob).arrayBuffer());
      store.set(key, bytes);
      return {
        key,
        size: bytes.byteLength,
        contentType: opts?.contentType ?? 'application/octet-stream',
      };
    }),
    download: vi.fn(async () => {
      throw new Error('not implemented');
    }),
    head: vi.fn(async () => {
      throw new Error('not implemented');
    }),
    exists: vi.fn(async (key) => store.has(key)),
    delete: vi.fn(async (key) => {
      store.delete(key);
    }),
    copy: vi.fn(async () => {}),
    list: vi.fn(async () => ({ items: [] })),
    url: vi.fn(async (key) => `https://signed.example/${key}?expires=3600`),
    signedUploadUrl: vi.fn(async () => {
      throw new Error('not implemented');
    }),
  };
}

describe('StorageService', () => {
  const tenantA = '11111111-1111-4111-8111-111111111111';
  const tenantB = '22222222-2222-4222-8222-222222222222';

  it('validates image magic bytes and uploads tenant-scoped PNGs', async () => {
    const adapter = createMockAdapter();
    const service = new StorageService(adapter);

    const validPng = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);

    const res = await service.uploadImage(tenantA, 'logos', validPng);
    expect(res.objectKey).toMatch(
      new RegExp(`^tenants/${tenantA}/logos/[0-9a-f-]+\\.png$`),
    );
    expect(res.contentType).toBe('image/png');
    expect(res.url).toContain(res.objectKey);
  });

  it('rejects non-image payloads and oversized buffers', async () => {
    const adapter = createMockAdapter();
    const service = new StorageService(adapter);

    await expect(
      service.uploadImage(
        tenantA,
        'products',
        Buffer.from('<html><script>alert(1)</script></html>'),
      ),
    ).rejects.toThrow(BadRequestException);

    const oversized = Buffer.alloc(2 * 1024 * 1024 + 1, 0xff);
    oversized[0] = 0xff;
    oversized[1] = 0xd8;
    oversized[2] = 0xff;
    await expect(
      service.uploadImage(tenantA, 'products', oversized),
    ).rejects.toThrow(BadRequestException);
  });

  it('blocks reading or referencing another tenant object key', async () => {
    const adapter = createMockAdapter();
    const service = new StorageService(adapter);

    await expect(
      service.getPresignedUrl(tenantA, `tenants/${tenantB}/logos/logo.png`),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.getPresignedUrl(tenantA, `tenants/${tenantA}/../secret.png`),
    ).rejects.toThrow(ForbiddenException);
  });
});
