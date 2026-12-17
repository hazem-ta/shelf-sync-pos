import { normalizeDigits } from './quantity';

const MAX_SAFE_WHOLE_UNITS = Math.floor(Number.MAX_SAFE_INTEGER / 100);

const moneyFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Formats integer piastres into a localized en-US currency string (e.g. "1,250.50 ج.م").
 */
export function formatMoney(piastres: number, currency = 'ج.م'): string {
  const safePiastres = Number.isFinite(piastres) ? Math.trunc(piastres) : 0;
  const amount = safePiastres === 0 ? 0 : safePiastres / 100;
  const formatted = moneyFormatter.format(amount);
  return currency ? `${formatted} ${currency}` : formatted;
}

/**
 * Formats integer piastres as a plain decimal string for form inputs (e.g. "19.99").
 */
export function moneyInput(piastres: number): string {
  const safePiastres = Number.isFinite(piastres) ? Math.trunc(piastres) : 0;
  const amount = safePiastres === 0 ? 0 : safePiastres / 100;
  return amount.toFixed(2);
}

/**
 * Parses a user-entered monetary amount into integer piastres without floating-point drift.
 */
export function parseMoney(input: unknown): number | null {
  if (
    input === null ||
    input === undefined ||
    typeof input === 'boolean' ||
    typeof input === 'object'
  ) {
    return null;
  }

  if (typeof input === 'number' && !Number.isFinite(input)) {
    return null;
  }

  const normalized = normalizeDigits(input)
    .replace(/\u066B/g, '.')
    .replace(/,/g, '')
    .trim();

  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(normalized);
  if (!match) {
    return null;
  }

  const whole = Number(match[1]);
  const frac = Number((match[2] ?? '').padEnd(2, '0'));

  if (!Number.isSafeInteger(whole) || whole > MAX_SAFE_WHOLE_UNITS) {
    return null;
  }

  const piastres = whole * 100 + frac;
  return Number.isSafeInteger(piastres) ? piastres : null;
}
