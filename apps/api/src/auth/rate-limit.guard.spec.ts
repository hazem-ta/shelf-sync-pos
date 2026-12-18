import type { ExecutionContext } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { RateLimitGuard } from './rate-limit.guard';

describe('RateLimitGuard', () => {
  it('allows requests cleanly when Upstash Redis is not configured', async () => {
    const guard = new RateLimitGuard();
    const ctx = {
      switchToHttp: () => ({
        getRequest: () => ({ ip: '127.0.0.1' }),
      }),
    } as unknown as ExecutionContext;

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
  });
});
