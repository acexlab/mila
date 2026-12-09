import { IST_TIMEZONE } from './constants';

/** Calendar date (YYYY-MM-DD) in Asia/Kolkata for the given instant. */
export function istDate(at: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(at);
}

/** Next IST midnight as a UTC instant. IST has no DST (UTC+5:30). */
export function nextIstMidnight(at: Date = new Date()): Date {
  const [y, m, d] = istDate(at).split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + 1, 0, 0, 0) - 330 * 60 * 1000);
}

/** Whole years between birth date (YYYY-MM-DD) and today in IST. */
export function ageFromBirthDate(birthDate: string, at: Date = new Date()): number {
  const [by, bm, bd] = birthDate.split('-').map(Number) as [number, number, number];
  const [ty, tm, td] = istDate(at).split('-').map(Number) as [number, number, number];
  let age = ty - by;
  if (tm < bm || (tm === bm && td < bd)) age -= 1;
  return age;
}
