import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent, type ReactNode } from 'react';
import type { ReportReason, StaffRole } from '@mila/shared';

export const REASONS: Record<ReportReason, string> = {
  harassment: 'Harassment', sexual_content: 'Sexual content', fake_or_scam: 'Fake profile or scam', underage: 'Seems under 18', hate: 'Hate speech', other: 'Something else',
};
export const CONTEXTS: Record<string, string> = { profile: 'Profile', discover: 'Discover', audio: 'Audio match', random_chat: 'Random chat', match_chat: 'Match chat' };
export const ACTIONS: Record<string, string> = {
  warn: 'Warned', restrict_live: 'Live turned off', restrict_all: 'Account restricted', ban: 'Banned', unban: 'Ban lifted', remove_photo: 'Photo removed', clear: 'Restrictions lifted',
};
export const STATUS: Record<string, string> = { active: 'Active', paused: 'Paused', restricted: 'Restricted', banned: 'Banned', deleted: 'Deleted', open: 'Open', in_review: 'Open', actioned: 'Acted on', dismissed: 'No violation' };
export const CATEGORIES: Record<string, string> = { intimate_image: 'Intimate image', privacy: 'Privacy', safety: 'Safety', account: 'Account', other: 'Other' };

const fmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
export const when = (iso: string | null) => (iso ? fmt.format(new Date(iso)) : 'never');
const dayFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
export const day = (iso: string | null) => (iso ? dayFmt.format(new Date(iso)) : '');
export const isAdmin = (role: StaffRole) => role !== 'moderator';
export function waited(iso: string) {
  const h = Math.floor((Date.now() - Date.parse(iso)) / 3600_000);
  return h < 1 ? 'under an hour' : h < 48 ? `${h} h` : `${Math.floor(h / 24)} days`;
}

export const go = (path: string) => {
  location.hash = `/${path}`;
};
export const Link = ({ to, children, className }: { to: string; children: ReactNode; className?: string }) => <a href={`#/${to}`} className={className}>{children}</a>;

export function Page({ title, back, children }: { title: string; back?: [string, string]; children: ReactNode }) {
  return (
    <main>
      {back ? <Link to={back[0]} className="back">← {back[1]}</Link> : null}
      <h1>{title}</h1>
      {children}
    </main>
  );
}
export const Problem = ({ error }: { error: Error | null }) => (error ? <p className="problem" role="alert">{error.message}</p> : null);
export const Tag = ({ tone, children }: { tone?: 'bad' | 'warn' | 'good'; children: ReactNode }) => <span className={`tag ${tone ?? ''}`}>{children}</span>;
export const Empty = ({ children }: { children: ReactNode }) => <p className="empty">{children}</p>;

/** Loading, failed or empty, in one place. */
export function State({ q, empty }: { q: { isPending: boolean; error: Error | null; data?: { items: unknown[] } }; empty: string }) {
  if (q.isPending) return <Empty>Loading…</Empty>;
  if (q.error) return <Problem error={q.error} />;
  return q.data?.items.length ? null : <Empty>{empty}</Empty>;
}

/** Runs a change, then reloads everything on screen. */
export function useChange<V = void>(fn: (v: V) => Promise<unknown>, done?: () => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      await qc.invalidateQueries();
      done?.();
    },
  });
}

/** A button that opens a reason box, because every decision needs a written reason. */
export function WithReason({ label, tone, ask, placeholder, minLength = 3, run }: {
  label: string; tone?: 'bad'; ask: string; placeholder?: string; minLength?: number; run: (reason: string) => Promise<unknown>;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const change = useChange(run, () => {
    setOpen(false);
    setText('');
  });
  if (!open) return <button type="button" className={tone} onClick={() => setOpen(true)}>{label}</button>;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    change.mutate(text.trim());
  };
  return (
    <form onSubmit={submit} className="reason">
      <label>{ask}<textarea autoFocus required minLength={minLength} maxLength={minLength > 3 ? 2000 : 500} rows={3} value={text} placeholder={placeholder} onChange={(e) => setText(e.target.value)} /></label>
      <Problem error={change.error} />
      <div className="row">
        <button type="submit" className={tone ?? 'main'} disabled={change.isPending || text.trim().length < minLength}>{label}</button>
        <button type="button" className="quiet" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  );
}
