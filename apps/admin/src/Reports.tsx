import type { AdminPage, AdminReportDto, AdminReportRow } from '@mila/shared';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from './api';
import { CONTEXTS, Empty, go, Link, Page, Problem, REASONS, State, STATUS, Tag, useChange, waited, when } from './ui';
import { Profile } from './User';

export function ReportsPage({ closed }: { closed: boolean }) {
  const q = useInfiniteQuery({
    queryKey: ['reports', closed], initialPageParam: '0', getNextPageParam: (p: AdminPage<AdminReportRow>) => p.nextCursor,
    queryFn: ({ pageParam }) => api<AdminPage<AdminReportRow>>(`reports?closed=${closed ? 1 : 0}&cursor=${pageParam}`),
  });
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <Page title="Reports">
      <div className="tabs"><Link to="reports" className={closed ? '' : 'on'}>Open</Link><Link to="reports/closed" className={closed ? 'on' : ''}>Closed</Link></div>
      <State q={{ isPending: q.isPending, error: q.error, data: { items } }} empty={closed ? 'No closed reports yet.' : 'Nothing is waiting. New reports appear here.'} />
      <ul className="list">
        {items.map((r) => (
          <li key={r.id}><Link to={`reports/${r.id}`}>
            <span><strong>{REASONS[r.reason as keyof typeof REASONS]}</strong> {!closed && r.priority <= 2 ? <Tag tone="bad">Urgent</Tag> : null}</span>
            <span className="muted">{r.reported.firstName ?? 'No name'} · {CONTEXTS[r.context]}{r.openAbout > 1 ? ` · ${r.openAbout} open reports about them` : ''}</span>
            <span className="muted end">{closed ? STATUS[r.status] : `waiting ${waited(r.createdAt)}`}</span>
          </Link></li>
        ))}
      </ul>
      {q.hasNextPage ? <button type="button" onClick={() => void q.fetchNextPage()} disabled={q.isFetchingNextPage}>Show more</button> : null}
    </Page>
  );
}

type Snapshot = { firstName?: string; bio?: string | null; prompts?: { q: string; a: string }[] };
type Line = { from: 'reporter' | 'reported'; body: string; at: string };
function Evidence({ e }: { e: AdminReportDto['evidence'][number] }) {
  if (e.kind === 'chat_excerpt') {
    const lines = e.snapshot as Line[];
    return (
      <div>
        <h3>The chat, last {lines.length} lines</h3>
        <ol className="chat">{lines.map((l, i) => <li key={i} className={l.from}><span className="muted">{l.from === 'reported' ? 'Reported person' : 'Reporter'}, {when(l.at)}</span>{l.body}</li>)}</ol>
      </div>
    );
  }
  const p = e.snapshot as Snapshot;
  return (
    <div>
      <h3>Their profile when it was reported</h3>
      <dl>
        <div><dt>Name</dt><dd>{p.firstName ?? 'None'}</dd></div>
        {p.bio ? <div><dt>Bio</dt><dd>{p.bio}</dd></div> : null}
        {p.prompts?.map((x) => <div key={x.q}><dt>{x.q}</dt><dd>{x.a}</dd></div>)}
      </dl>
    </div>
  );
}

const DECISIONS = [
  ['dismiss', 'No violation', 'Nothing changes.'],
  ['clear', 'No violation, and lift restrictions', 'Use this when a report turned Live off by mistake.'],
  ['warn', 'Warn', 'They see a warning in the app.'],
  ['remove_photo', 'Remove a photo', 'Tap the photo above first.'],
  ['restrict_live', 'Turn off Live', 'No audio matches or random chats.'],
  ['restrict_all', 'Restrict the account', 'No Discover and no Live. They can appeal.'],
  ['ban', 'Ban', 'Signs them out for good and ends their matches.'],
] as const;

function Decide({ r, photoId }: { r: AdminReportDto; photoId?: string }) {
  const [decision, setDecision] = useState('');
  const [reason, setReason] = useState('');
  const [days, setDays] = useState('');
  const [closeOthers, setCloseOthers] = useState(true);
  const others = r.user.reports.filter((x) => x.id !== r.id && ['open', 'in_review'].includes(x.status)).length;
  const limited = decision === 'restrict_live' || decision === 'restrict_all';
  const save = useChange(
    () => api(`reports/${r.id}/resolve`, { decision, reason: reason.trim(), days: limited && days ? Number(days) : undefined, photoId: decision === 'remove_photo' ? photoId : undefined, closeOthers: others > 0 && closeOthers }),
    () => go('reports'),
  );
  return (
    <form className="decide" onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(); }}>
      <h2>Decide</h2>
      <fieldset>
        <legend className="hidden">Decision</legend>
        {DECISIONS.map(([k, label, hint]) => (
          <label key={k} className="choice"><input type="radio" name="decision" value={k} checked={decision === k} onChange={() => setDecision(k)} /><span><strong>{label}</strong><small>{hint}</small></span></label>
        ))}
      </fieldset>
      {limited ? <label>For how long<select value={days} onChange={(e) => setDays(e.target.value)}><option value="">No end date</option><option value="1">1 day</option><option value="7">7 days</option><option value="30">30 days</option></select></label> : null}
      <label>Reason<textarea rows={3} required minLength={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Other staff see this. The person does not." /></label>
      {others ? <label className="check"><input type="checkbox" checked={closeOthers} onChange={(e) => setCloseOthers(e.target.checked)} />Close {others} other open {others === 1 ? 'report' : 'reports'} about them too</label> : null}
      <Problem error={save.error} />
      <button type="submit" className="main" disabled={!decision || reason.trim().length < 3 || (decision === 'remove_photo' && !photoId) || save.isPending}>Save decision</button>
    </form>
  );
}

export function ReportPage({ id }: { id: string }) {
  const q = useQuery({ queryKey: ['report', id], queryFn: () => api<AdminReportDto>(`reports/${id}`) });
  const [photoId, setPhotoId] = useState<string>();
  if (!q.data) return <Page title="Report" back={['reports', 'Reports']}>{q.error ? <Problem error={q.error} /> : <Empty>Loading…</Empty>}</Page>;
  const r = q.data;
  const open = r.status === 'open' || r.status === 'in_review';
  return (
    <Page title={REASONS[r.reason as keyof typeof REASONS]} back={['reports', 'Reports']}>
      <p className="muted">{CONTEXTS[r.context]}, {when(r.createdAt)}. The reporter has sent {r.reporter.reportsSent} {r.reporter.reportsSent === 1 ? 'report' : 'reports'}{r.reporter.dismissed ? `, ${r.reporter.dismissed} without a violation` : ''}. <Link to={`users/${r.reporter.userId}`}>See the reporter</Link></p>
      {r.context === 'audio' ? <p className="note">Calls are never recorded, so there is no sound to check.</p> : null}
      <div className="split">
        <div>
          {r.details ? <section><h2>What the reporter wrote</h2><blockquote>{r.details}</blockquote></section> : null}
          <section><h2>Evidence</h2>{r.evidence.map((e) => <Evidence key={e.id} e={e} />)}</section>
          <Profile u={r.user} onPhoto={open ? setPhotoId : undefined} picked={photoId} />
          <p><Link to={`users/${r.user.userId}`}>Open their page</Link></p>
        </div>
        {open ? <Decide r={r} photoId={photoId} /> : <p><Tag>{STATUS[r.status]}</Tag></p>}
      </div>
    </Page>
  );
}
