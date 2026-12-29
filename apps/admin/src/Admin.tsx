import type { AdminAuditRow, AdminConfigRow, AdminPage } from '@mila/shared';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from './api';
import { Empty, Link, Page, Problem, State, useChange, when } from './ui';

const LABELS: Record<string, [label: string, hint: string]> = {
  login_enabled: ['Sign-in', 'Off: nobody can sign in. People already signed in stay.'],
  discover_enabled: ['Discover', 'Off: nobody can swipe.'],
  live_audio_enabled: ['Audio match', 'Off: nobody can join. Calls in progress finish.'],
  live_chat_enabled: ['Random chat', 'Off: nobody can join. Chats in progress finish.'],
  photo_check_enabled: ['Selfie checks', 'On: people can send a selfie to earn the blue check. Someone must look at Selfies every day, because we promise to delete each one within 7 days. Off: nobody is asked.'],
  sms_per_day: ['Sign-in SMS a day', 'For everyone together. Each one costs money.'],
  swipes_per_day: ['Swipes a day', 'Per person'],
  audio_per_day: ['Voice calls a day: Free', 'Per person'],
  audio_per_day_premium: ['Voice calls a day: Premium', 'Per person'],
  audio_per_day_super: ['Voice calls a day: Super Premium', 'Per person'],
  chat_per_day: ['Random chats a day', 'Per person'],
  audio_seconds: ['Audio match length', 'Seconds'],
  chat_seconds: ['Random chat length', 'Seconds'],
  decision_window_seconds: ['Time to decide after a match', 'Seconds'],
};

function Setting({ c }: { c: AdminConfigRow }) {
  const [label, hint] = LABELS[c.key] ?? [c.key, ''];
  const [draft, setDraft] = useState(String(c.value));
  const [sure, setSure] = useState(false);
  const save = useChange((value: boolean | number) => api(`config/${c.key}`, { value }, 'PUT'), () => setSure(false));
  return (
    <li className="setting">
      <div><strong>{label}</strong><small>{hint}</small><Problem error={save.error} /></div>
      {typeof c.value === 'boolean' ? (
        sure ? (
          <div className="row">
            <button type="button" className={c.value ? 'bad' : 'main'} disabled={save.isPending} onClick={() => save.mutate(!c.value)}>{c.value ? 'Turn off for everyone' : 'Turn on for everyone'}</button>
            <button type="button" className="quiet" onClick={() => setSure(false)}>Cancel</button>
          </div>
        ) : <button type="button" role="switch" aria-checked={c.value} aria-label={label} className="switch" onClick={() => setSure(true)}>{c.value ? 'On' : 'Off'}</button>
      ) : (
        <form className="row" onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(Number(draft)); }}>
          <input type="number" min={0} max={10000} value={draft} onChange={(e) => setDraft(e.target.value)} aria-label={label} />
          <button type="submit" disabled={save.isPending || draft === '' || Number(draft) === c.value}>Save</button>
        </form>
      )}
    </li>
  );
}
export function SettingsPage() {
  const q = useQuery({ queryKey: ['config'], queryFn: () => api<AdminConfigRow[]>('config') });
  if (!q.data) return <Page title="Settings">{q.error ? <Problem error={q.error} /> : <Empty>Loading…</Empty>}</Page>;
  const switches = q.data.filter((c) => typeof c.value === 'boolean');
  return (
    <Page title="Settings">
      <h2>On and off</h2>
      <ul className="settings">{switches.map((c) => <Setting key={c.key} c={c} />)}</ul>
      <h2>Limits and times</h2>
      <ul className="settings">{q.data.filter((c) => !switches.includes(c)).map((c) => <Setting key={c.key} c={c} />)}</ul>
    </Page>
  );
}

export function AuditPage() {
  const q = useInfiniteQuery({
    queryKey: ['audit'], initialPageParam: '', getNextPageParam: (p: AdminPage<AdminAuditRow>) => p.nextCursor,
    queryFn: ({ pageParam }) => api<AdminPage<AdminAuditRow>>(`audit${pageParam ? `?cursor=${pageParam}` : ''}`),
  });
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <Page title="Audit log">
      <p className="muted">Everything staff look at or change. Nobody can edit this list.</p>
      <State q={{ isPending: q.isPending, error: q.error, data: { items } }} empty="Nothing yet." />
      <div className="table"><table>
        <thead><tr><th>When</th><th>Who</th><th>What</th><th>Details</th></tr></thead>
        <tbody>{items.map((a) => (
          <tr key={a.id}>
            <td>{when(a.createdAt)}</td><td>{a.actor ?? 'System'}</td>
            <td>{a.action.replace(/^admin\./, '').replaceAll('_', ' ')}{a.targetType === 'user' && a.targetId ? <> (<Link to={`users/${a.targetId}`}>person</Link>)</> : null}</td>
            <td className="muted">{a.meta ? Object.entries(a.meta as object).filter(([, v]) => v !== null && v !== '').map(([k, v]) => `${k}: ${String(v)}`).join(', ') : ''}</td>
          </tr>
        ))}</tbody>
      </table></div>
      {q.hasNextPage ? <button type="button" onClick={() => void q.fetchNextPage()} disabled={q.isFetchingNextPage}>Show more</button> : null}
    </Page>
  );
}
