export interface Holiday {
  date: string; // YYYY-MM-DD
  name: string;
}

export const LIBRARY_HOLIDAYS: Holiday[] = [
  // 2026
  { date: '2026-01-01', name: 'New Year Day' },
  { date: '2026-01-14', name: 'Makar Sankranti' },
  { date: '2026-01-26', name: 'Republic Day' },
  { date: '2026-03-04', name: 'Holi' },
  { date: '2026-03-21', name: 'Eid-ul-Fitr' },
  { date: '2026-03-27', name: 'Ram Navami' },
  { date: '2026-04-03', name: 'Good Friday' },
  { date: '2026-04-14', name: 'Ambedkar Jayanti' },
  { date: '2026-05-01', name: 'Buddha Purnima' },
  { date: '2026-05-27', name: 'Eid-ul-Adha' },
  { date: '2026-08-15', name: 'Independence Day' },
  { date: '2026-08-28', name: 'Raksha Bandhan' },
  { date: '2026-09-04', name: 'Janmashtami' },
  { date: '2026-10-02', name: 'Gandhi Jayanti' },
  { date: '2026-10-20', name: 'Dussehra' },
  { date: '2026-11-08', name: 'Diwali' },
  { date: '2026-11-10', name: 'Bhai Dooj' },
  { date: '2026-11-24', name: 'Guru Nanak Jayanti' },
  { date: '2026-12-25', name: 'Christmas Day' },
  // 2027
  { date: '2027-01-01', name: 'New Year Day' },
  { date: '2027-01-14', name: 'Makar Sankranti' },
  { date: '2027-01-26', name: 'Republic Day' },
  { date: '2027-03-10', name: 'Eid-ul-Fitr' },
  { date: '2027-03-22', name: 'Holi' },
  { date: '2027-04-14', name: 'Ambedkar Jayanti' },
  { date: '2027-04-15', name: 'Ram Navami' },
  { date: '2027-08-15', name: 'Independence Day' },
  { date: '2027-08-17', name: 'Raksha Bandhan' },
  { date: '2027-08-24', name: 'Janmashtami' },
  { date: '2027-10-02', name: 'Gandhi Jayanti' },
  { date: '2027-10-09', name: 'Dussehra' },
  { date: '2027-10-29', name: 'Diwali' },
  { date: '2027-12-25', name: 'Christmas Day' },
];

export const HOLIDAY_MAP = new Map<string, string>(
  LIBRARY_HOLIDAYS.map((h) => [h.date, h.name])
);

export function getHoliday(dateIso: string): string | undefined {
  return HOLIDAY_MAP.get(dateIso);
}

export function getHolidaysInMonth(yearMonth: string): Holiday[] {
  return LIBRARY_HOLIDAYS.filter((h) => h.date.startsWith(yearMonth));
}
