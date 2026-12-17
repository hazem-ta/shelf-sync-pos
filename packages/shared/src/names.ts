import { normalizeDigits } from './quantity';

/**
 * Normalizes Arabic/Latin names for deduplication and search matching.
 */
export function normalizeName(value: unknown): string {
  return normalizeDigits(value)
    .replace(/\u0640/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}
