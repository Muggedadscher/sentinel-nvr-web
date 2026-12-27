import { describe, expect, it } from 'vitest';
import { fmtAxisTime } from '../../src/api';

const at = (h: number, m: number) => new Date(2026, 9, 6, h, m).getTime();
/** Intl puts a narrow no-break space before AM/PM */
const plain = (s: string) => s.replace(/\s/g, ' ');

describe('fmtAxisTime', () => {
  it('24-hour clock: always hours and minutes', () => {
    expect(fmtAxisTime(at(8, 0), 'de-DE')).toBe('08:00');
    expect(fmtAxisTime(at(17, 30), 'de-DE')).toBe('17:30');
  });
  it('12-hour clock: minutes only where there are some, no leading zero', () => {
    expect(plain(fmtAxisTime(at(8, 0), 'en-US'))).toBe('8 AM');
    expect(plain(fmtAxisTime(at(0, 0), 'en-US'))).toBe('12 AM');
    expect(plain(fmtAxisTime(at(12, 30), 'en-US'))).toBe('12:30 PM');
  });
});
