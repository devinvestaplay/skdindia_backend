import { describe, expect, it } from 'vitest';
import { getIstCalendarContext, normalizePhoneToE164 } from './enquiry-utils.js';

describe('Enquiry Utils (Phone Normalization & IST Calendar)', () => {
  it('normalizes valid Indian national and international phone numbers to E.164', () => {
    expect(normalizePhoneToE164('9876543210')).toBe('+919876543210');
    expect(normalizePhoneToE164('09876543210')).toBe('+919876543210');
    expect(normalizePhoneToE164('919876543210')).toBe('+919876543210');
    expect(normalizePhoneToE164('+91 98765-43210')).toBe('+919876543210');
    expect(() => normalizePhoneToE164('12345')).toThrow();
  });

  it('computes businessDate and next midnight IST reset boundary accurately', () => {
    // 23:59:59 IST on Dec 10, 2026 = 18:29:59 UTC on Dec 10, 2026
    const beforeMidnight = new Date('2026-12-10T18:29:59.000Z');
    expect(getIstCalendarContext(beforeMidnight)).toEqual({
      businessDate: '2026-12-10',
      eligibleAgainAt: '2026-12-10T18:30:00.000Z',
    });

    // 00:00:00 IST on Dec 11, 2026 = 18:30:00 UTC on Dec 10, 2026
    const atMidnight = new Date('2026-12-10T18:30:00.000Z');
    expect(getIstCalendarContext(atMidnight)).toEqual({
      businessDate: '2026-12-11',
      eligibleAgainAt: '2026-12-11T18:30:00.000Z',
    });
  });
});
