export interface AttendanceEntry {
  date: string;
  status: string;
  check_in_time?: string | null;
  check_out_time?: string | null;
}

export function timeToMinutes(t?: string | null): number | null {
  if (!t || typeof t !== 'string') return null;
  const parts = t.trim().split(':');
  if (parts.length < 2) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (Number.isNaN(h) || Number.isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

export function formatTime12(t?: string | null): string {
  const mins = timeToMinutes(t);
  if (mins === null) return '—';
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function durationMinutes(checkIn?: string | null, checkOut?: string | null): number | null {
  const a = timeToMinutes(checkIn);
  const b = timeToMinutes(checkOut);
  if (a === null || b === null || b <= a) return null;
  return b - a;
}

export function formatDuration(mins: number | null): string {
  if (mins === null || mins <= 0) return '—';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}
