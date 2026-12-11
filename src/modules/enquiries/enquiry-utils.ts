import { BadRequestException } from '@nestjs/common';

/**
 * Normalizes Indian national/international and valid E.164 phone numbers to +<digits>.
 */
export function normalizePhoneToE164(raw: string): string {
  const cleaned = raw.trim().replace(/[\s\-().]/g, '');

  if (/^[6-9]\d{9}$/.test(cleaned)) {
    return `+91${cleaned}`;
  }
  if (/^0[6-9]\d{9}$/.test(cleaned)) {
    return `+91${cleaned.slice(1)}`;
  }
  if (/^91[6-9]\d{9}$/.test(cleaned)) {
    return `+${cleaned}`;
  }
  if (/^\+91[6-9]\d{9}$/.test(cleaned)) {
    return cleaned;
  }
  if (/^\+[1-9]\d{6,14}$/.test(cleaned)) {
    return cleaned;
  }

  throw new BadRequestException(
    'Please enter a valid mobile number (e.g. 10-digit Indian number or +91XXXXXXXXXX).',
  );
}

/**
 * Computes the current calendar date in Asia/Kolkata (YYYY-MM-DD) and the exact
 * UTC ISO timestamp for the next 00:00:00 IST reset boundary.
 */
export function getIstCalendarContext(now: Date = new Date()): {
  businessDate: string;
  eligibleAgainAt: string;
} {
  const businessDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);

  const [yearStr, monthStr, dayStr] = businessDate.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  // Midnight 00:00:00 IST of the next calendar day is UTC midnight minus 5h30m.
  const nextMidnightIstUtcMs =
    Date.UTC(year, month - 1, day + 1, 0, 0, 0, 0) - 330 * 60 * 1000;

  return {
    businessDate,
    eligibleAgainAt: new Date(nextMidnightIstUtcMs).toISOString(),
  };
}
