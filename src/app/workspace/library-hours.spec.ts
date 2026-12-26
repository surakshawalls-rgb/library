import { getLibraryHoursStatus } from './home-calendar.component';
import { NOTICE_TEMPLATES } from '../services/notice.service';
import { profileCompletion } from '../services/auth.service';
import {
  durationMinutes,
  formatDuration,
  formatTime12,
  timeToMinutes,
} from './attendance-utils';

describe('Attendance duration & formatting helpers', () => {
  it('parses HH:mm:ss and formats 12-hour time', () => {
    expect(timeToMinutes('08:30:00')).toBe(510);
    expect(formatTime12('08:30:00')).toBe('8:30 AM');
    expect(formatTime12('13:05:00')).toBe('1:05 PM');
    expect(formatTime12(null)).toBe('—');
  });

  it('calculates study duration accurately', () => {
    expect(durationMinutes('08:00:00', '12:30:00')).toBe(270);
    expect(formatDuration(270)).toBe('4h 30m');
    expect(formatDuration(120)).toBe('2h');
    expect(formatDuration(45)).toBe('45m');
    expect(durationMinutes('12:00:00', '11:00:00')).toBeNull();
  });
});

describe('Library attendance hours (7:00 AM – 8:00 PM IST)', () => {
  const ist = (hour: number, minute: number) =>
    Date.UTC(2026, 11, 26, hour, minute) - 19800000;

  it('closes at 6:59 AM IST', () => {
    const s = getLibraryHoursStatus(ist(6, 59));
    expect(s.isOpen).toBeFalse();
    expect(s.timeFormatted).toBe('6:59 AM');
  });

  it('opens exactly at 7:00 AM IST', () => {
    const s = getLibraryHoursStatus(ist(7, 0));
    expect(s.isOpen).toBeTrue();
    expect(s.timeFormatted).toBe('7:00 AM');
  });

  it('stays open at 7:59 PM IST', () => {
    const s = getLibraryHoursStatus(ist(19, 59));
    expect(s.isOpen).toBeTrue();
    expect(s.timeFormatted).toBe('7:59 PM');
  });

  it('closes at 8:00 PM IST', () => {
    const s = getLibraryHoursStatus(ist(20, 0));
    expect(s.isOpen).toBeFalse();
    expect(s.timeFormatted).toBe('8:00 PM');
  });

  it('blocks late-night check-in at 9:36 PM IST', () => {
    const s = getLibraryHoursStatus(ist(21, 36));
    expect(s.isOpen).toBeFalse();
    expect(s.timeFormatted).toBe('9:36 PM');
  });
});

describe('Announcement notice templates', () => {
  it('provides all 7 predefined templates replacing Bulk WhatsApp', () => {
    expect(NOTICE_TEMPLATES.length).toBe(7);
    const keys = NOTICE_TEMPLATES.map((t) => t.key);
    expect(keys).toEqual([
      'renewal',
      'welcome',
      'birthday',
      'discipline',
      'fee_reminder',
      'holiday',
      'custom',
    ]);
  });
});

describe('Profile completion tiers & King badge', () => {
  const base = {
    name: '',
    mobile: '',
    gmail: '',
    goal: '',
    language: '',
    photo: '',
    theme: 'system' as const,
    notifications: true,
  };

  it('returns red tier for very little info (<40%)', () => {
    const r = profileCompletion({ ...base, name: 'Asha' });
    expect(r.percent).toBe(20);
    expect(r.tier).toBe('red');
  });

  it('returns yellow tier for partial info (40-69%)', () => {
    const r = profileCompletion({ ...base, name: 'Asha', mobile: '9999999999' });
    expect(r.percent).toBe(40);
    expect(r.tier).toBe('yellow');
  });

  it('returns green tier for proper info (70-99%)', () => {
    const r = profileCompletion({
      ...base,
      name: 'Asha',
      mobile: '9999999999',
      goal: 'UPSC',
      language: 'English',
    });
    expect(r.percent).toBe(80);
    expect(r.tier).toBe('green');
  });

  it('awards king badge at 100%', () => {
    const r = profileCompletion({
      ...base,
      name: 'Asha',
      mobile: '9999999999',
      goal: 'UPSC',
      language: 'English',
      photo: 'data:image/jpeg;base64,abc',
    });
    expect(r.percent).toBe(100);
    expect(r.tier).toBe('king');
  });
});
