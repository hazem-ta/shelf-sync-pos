const DATE_INPUT_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function parseDateParts(
  value: string,
): { year: number; month: number; day: number } | null {
  const match = DATE_INPUT_RE.exec(value);
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const candidate = new Date(year, month - 1, day);
  candidate.setFullYear(year);

  if (
    candidate.getFullYear() !== year ||
    candidate.getMonth() !== month - 1 ||
    candidate.getDate() !== day
  ) {
    return null;
  }

  return { year, month, day };
}

/**
 * Formats a Date as local YYYY-MM-DD.
 */
export function formatDate(date: Date = new Date()): string {
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = pad2(date.getMonth() + 1);
  const day = pad2(date.getDate());
  return `${year}-${month}-${day}`;
}

/**
 * Returns local YYYY-MM-DD suitable for HTML date inputs.
 */
export function todayInput(date: Date = new Date()): string {
  return formatDate(date);
}

/**
 * Returns the inclusive start and end YYYY-MM-DD strings for the given date's month.
 */
export function monthRange(date: Date = new Date()): {
  from: string;
  to: string;
} {
  if (Number.isNaN(date.getTime())) {
    return { from: '', to: '' };
  }
  const year = date.getFullYear();
  const month = date.getMonth();
  const fromDate = new Date(year, month, 1);
  const toDate = new Date(year, month + 1, 0);
  return {
    from: formatDate(fromDate),
    to: formatDate(toDate),
  };
}

/**
 * Checks whether the input is a valid Gregorian calendar date in YYYY-MM-DD format.
 */
export function isValidDateInput(value: unknown): boolean {
  if (typeof value !== 'string') {
    return false;
  }
  return parseDateParts(value) !== null;
}

/**
 * Returns true if the given date represents a calendar date strictly after today.
 */
export function isFutureDate(value: unknown): boolean {
  const today = todayInput();
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      return false;
    }
    return formatDate(value) > today;
  }
  if (typeof value !== 'string' || !isValidDateInput(value)) {
    return false;
  }
  return value > today;
}

/**
 * Formats a Date, YYYY-MM-DD string, or ISO datetime string as DD/MM/YYYY for UI display.
 */
export function displayDate(value: unknown): string {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      return '';
    }
    return `${pad2(value.getDate())}/${pad2(value.getMonth() + 1)}/${String(value.getFullYear()).padStart(4, '0')}`;
  }

  if (typeof value !== 'string') {
    return '';
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return '';
  }

  const dateOnly = parseDateParts(trimmed);
  if (dateOnly) {
    return `${pad2(dateOnly.day)}/${pad2(dateOnly.month)}/${String(dateOnly.year).padStart(4, '0')}`;
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return '';
  }
  return `${pad2(parsed.getDate())}/${pad2(parsed.getMonth() + 1)}/${String(parsed.getFullYear()).padStart(4, '0')}`;
}
