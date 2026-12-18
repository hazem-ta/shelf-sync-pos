import {
  type CanActivate,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
import { loadEnv } from '../config/env';
import type { AuthenticatedRequest } from './auth.types';

@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly ratelimit: Ratelimit | null = null;

  constructor() {
    const env = loadEnv();
    if (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) {
      const redis = new Redis({
        url: env.UPSTASH_REDIS_REST_URL,
        token: env.UPSTASH_REDIS_REST_TOKEN,
      });

      this.ratelimit = new Ratelimit({
        redis,
        limiter: Ratelimit.slidingWindow(60, '60 s'),
        analytics: false,
        prefix: 'shelf-sync-pos:rl',
      });
    }
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!this.ratelimit) {
      return true;
    }

    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const identifier = req.auth?.userId ?? req.ip ?? 'anon';
    const result = await this.ratelimit.limit(identifier);

    if (!result.success) {
      throw new HttpException(
        'Too many requests. Please try again shortly.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return true;
  }
}
