import { formatMoney, parseWholeQty } from '@shelf-sync/shared';
import { describe, expect, it } from 'vitest';
import { cn } from '@/lib/utils';

describe('web smoke test', () => {
  it('merges Tailwind classes with cn()', () => {
    expect(cn('px-2 py-1', 'px-4')).toBe('py-1 px-4');
  });

  it('imports formatMoney and parseWholeQty from @shelf-sync/shared', () => {
    expect(typeof formatMoney).toBe('function');
    expect(typeof parseWholeQty).toBe('function');
    expect(formatMoney(12550)).toContain('125.5');
    expect(parseWholeQty(5)).toBe(5);
  });
});
