const ARABIC_INDIC_ZERO = 0x0660;
const PERSIAN_ZERO = 0x06f0;

/**
 * Converts Arabic-Indic (٠-٩) and Persian (۰-۹) digits to ASCII (0-9).
 */
export function normalizeDigits(input: unknown): string {
  if (input === null || input === undefined) {
    return '';
  }
  return String(input).replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (ch) => {
    const code = ch.charCodeAt(0);
    const offset =
      code >= PERSIAN_ZERO ? code - PERSIAN_ZERO : code - ARABIC_INDIC_ZERO;
    return String(offset);
  });
}

/**
 * Parses a strictly whole-integer quantity, returning null on fractional, negative, or non-numeric inputs.
 */
export function parseWholeQty(
  input: unknown,
  options?: { min?: number },
): number | null {
  const min = options?.min ?? 1;

  if (
    input === null ||
    input === undefined ||
    typeof input === 'boolean' ||
    typeof input === 'object'
  ) {
    return null;
  }

  if (typeof input === 'number') {
    if (!Number.isSafeInteger(input) || input < min) {
      return null;
    }
    return input === 0 ? 0 : input;
  }

  if (typeof input !== 'string') {
    return null;
  }

  const normalized = normalizeDigits(input).trim();
  if (!/^\d+$/.test(normalized)) {
    return null;
  }

  const parsed = Number(normalized);
  if (!Number.isSafeInteger(parsed) || parsed < min) {
    return null;
  }

  return parsed;
}

export interface StockDisplayParams {
  stockQty: number;
  minorUnitLabel: string;
  majorUnitLabel?: string | null;
  majorFactor?: number | null;
}

/**
 * Formats base stock quantity into dual-unit display when a valid major unit (factor >= 2) is configured.
 */
export function formatStockDisplay(params: StockDisplayParams): string {
  const qty = Number.isFinite(params.stockQty)
    ? Math.trunc(params.stockQty)
    : 0;
  const minorLabel = params.minorUnitLabel;
  const majorLabel = params.majorUnitLabel?.trim();
  const factor =
    params.majorFactor !== null &&
    params.majorFactor !== undefined &&
    Number.isFinite(params.majorFactor)
      ? Math.trunc(params.majorFactor)
      : 0;

  if (!majorLabel || factor < 2 || qty <= 0) {
    return `${qty} ${minorLabel}`;
  }

  const majorCount = Math.trunc(qty / factor);
  const minorCount = qty % factor;

  if (majorCount === 0) {
    return `${minorCount} ${minorLabel}`;
  }
  if (minorCount === 0) {
    return `${majorCount} ${majorLabel}`;
  }
  return `${majorCount} ${majorLabel} + ${minorCount} ${minorLabel}`;
}
