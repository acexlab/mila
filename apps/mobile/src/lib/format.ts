import { IntentLabel, type Intent } from '@mila/shared';

export const intentLabel = (i: string | null | undefined) => (i && i in IntentLabel ? IntentLabel[i as Intent] : '');

/** "0:42" from milliseconds left. */
export function clock(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Indian mobile input: keep the 10 digits, show as "98470 12345". */
export const digits = (s: string) => s.replace(/\D/g, '').slice(0, 10);
export const prettyPhone = (d: string) => (d.length > 5 ? `${d.slice(0, 5)} ${d.slice(5)}` : d);
export const isIndianMobile = (d: string) => /^[6-9]\d{9}$/.test(d);

/** "27 December" in the person's own time zone. */
export const dayMonth = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' });

export const timeAgo = (iso: string) => {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 1) return 'now';
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h}h` : `${Math.round(h / 24)}d`;
};
