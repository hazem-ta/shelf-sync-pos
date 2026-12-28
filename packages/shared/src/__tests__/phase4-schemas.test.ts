import { describe, expect, it } from 'vitest';
import {
  closeShiftSchema,
  openShiftSchema,
  SHIFT_STATUSES,
  shiftStatusSchema,
} from '../index';

describe('phase 4 operations schemas', () => {
  it('validates shift open and close payloads', () => {
    expect(SHIFT_STATUSES).toEqual(['open', 'closed']);
    expect(shiftStatusSchema.parse('open')).toBe('open');
    expect(shiftStatusSchema.parse('closed')).toBe('closed');

    const opened = openShiftSchema.parse({});
    expect(opened.openingFloat).toBe(0);
    expect(opened.notes).toBe('');

    const openedWithFloat = openShiftSchema.parse({
      openingFloat: 50000,
      notes: 'عهدة الصباح',
    });
    expect(openedWithFloat.openingFloat).toBe(50000);

    const closed = closeShiftSchema.parse({
      countedCash: 125000,
      closingNotes: 'مطابق للدرج',
    });
    expect(closed.countedCash).toBe(125000);
  });

  it('rejects negative or fractional cash amounts on shifts', () => {
    expect(() => openShiftSchema.parse({ openingFloat: -1 })).toThrow();
    expect(() => openShiftSchema.parse({ openingFloat: 12.5 })).toThrow();
    expect(() => closeShiftSchema.parse({ countedCash: -100 })).toThrow();
    expect(() => closeShiftSchema.parse({ countedCash: 99.9 })).toThrow();
  });
});
