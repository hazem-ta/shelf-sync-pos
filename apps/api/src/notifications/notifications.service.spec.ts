import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { DatabaseService } from '../database/database.service';
import { NotificationsService } from './notifications.service';

describe('NotificationsService', () => {
  it('returns unconfigured gracefully when RESEND_API_KEY is unset', async () => {
    const dbMock = {
      withTenant: vi.fn(async (_tenantId: string, fn: (tx: unknown) => unknown) =>
        fn({
          select: () => ({
            from: () => ({
              where: () => ({
                orderBy: async () => [
                  {
                    id: '11111111-1111-4111-8111-111111111111',
                    name: 'سلك نحاس',
                    minorUnitLabel: 'متر',
                    stockQty: 2,
                    lowStockThreshold: 10,
                  },
                ],
              }),
            }),
          }),
        }),
      ),
    } as unknown as DatabaseService;

    const service = new NotificationsService(dbMock);

    const lowStockResult = await service.sendLowStockAlert(
      'tenant-1',
      'owner@shop.com',
    );
    expect(lowStockResult.sent).toBe(false);
    expect(lowStockResult.reason).toBe('unconfigured');

    await expect(
      service.sendLowStockAlert('tenant-1', 'bad-email'),
    ).rejects.toThrow(BadRequestException);
  });

  it('returns no_low_stock when no products are below threshold', async () => {
    const dbMock = {
      withTenant: vi.fn(async (_tenantId: string, fn: (tx: unknown) => unknown) =>
        fn({
          select: () => ({
            from: () => ({
              where: () => ({
                orderBy: async () => [],
              }),
            }),
          }),
        }),
      ),
    } as unknown as DatabaseService;

    const service = new NotificationsService(dbMock);
    const result = await service.sendLowStockAlert('tenant-1', 'a@b.com');
    expect(result).toEqual({
      sent: false,
      messageId: null,
      reason: 'no_low_stock',
    });
  });
});
