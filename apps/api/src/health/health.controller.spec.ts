import { describe, expect, it, vi } from 'vitest';
import type { DatabaseService, DbHealthStatus } from '../database/database.service';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  it.each<DbHealthStatus>(['connected', 'unconfigured', 'error'])(
    'returns health status with db=%s',
    async (dbStatus) => {
      const mockDatabaseService = {
        checkHealth: vi.fn().mockResolvedValue(dbStatus),
      } as unknown as DatabaseService;

      const controller = new HealthController(mockDatabaseService);
      const response = await controller.getHealth();

      expect(response.status).toBe('ok');
      expect(response.service).toBe('shelf-sync-pos-api');
      expect(response.db).toBe(dbStatus);
      expect(Number.isNaN(Date.parse(response.timestamp))).toBe(false);
    },
  );
});
