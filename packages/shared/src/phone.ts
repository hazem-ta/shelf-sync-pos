import { normalizeDigits } from './quantity';

/**
 * Normalizes phone numbers: converts Arabic/Persian digits, strips formatting, and converts +20/0020 to leading 0.
 */
export function normalizePhone(input: unknown): string {
  const cleaned = normalizeDigits(input).replace(/[\s\-()]/g, '').trim();
  if (cleaned.startsWith('+20')) {
    return `0${cleaned.slice(3)}`.replace(/\+/g, '');
  }
  if (cleaned.startsWith('0020')) {
    return `0${cleaned.slice(4)}`.replace(/\+/g, '');
  }
  return cleaned.replace(/\+/g, '');
}

/**
 * Validates that a normalized phone number consists of 7 to 15 ASCII digits.
 */
export function isValidPhone(input: unknown): boolean {
  const normalized = normalizePhone(input);
  return /^\d{7,15}$/.test(normalized);
}
