import type { AdminAppealRow, AdminGrievanceRow, AdminPage, AdminPhotoRow } from '@mila/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from './api';
import { ACTIONS, CATEGORIES, Link, Page, Problem, State, Tag, useChange, WithReason, when } from './ui';

const useList = <T,>(name: string) => useQuery({ queryKey: [name], queryFn: () => api<AdminPage<T>>(name) });

function PhotoCard({ p }: { p: AdminPhotoRow }) {
  const approve = useChange(() => api(`photos/${p.id}`, { decision: 'approve' }));
  return (
    <li className="card">
      {p.url ? <img src={p.url} alt={`Photo from ${p.firstName ?? 'someone'}`} /> : null}
      <Link to={`users/${p.userId}`}>{p.firstName ?? 'No name'}</Link>
      <Problem error={approve.error} />
      <div className="actions">
        <button type="button" className="main" disabled={approve.isPending} onClick={() => approve.mutate()}>Approve</button>
        <WithReason label="Reject" tone="bad" ask="Why?" run={(reason) => api(`photos/${p.id}`, { decision: 'reject', reason })} />
      </div>
    </li>
  );
}
export function PhotosPage() {
  const q = useList<AdminPhotoRow>('photos');
  return (
    <Page title="Photos">
      <p className="muted">The automatic check wasn't sure about these. Nobody else sees them until you approve them.</p>
      <State q={q} empty="No photos are waiting." />
      <ul className="cards">{q.data?.items.map((p) => <PhotoCard key={p.id} p={p} />)}</ul>
    </Page>
  );
}

export function AppealsPage() {
  const q = useList<AdminAppealRow>('appeals');
  return (
    <Page title="Appeals">
      <State q={q} empty="No appeals are waiting." />
      {q.data?.items.map((a) => (
        <article key={a.id}>
          <h2><Link to={`users/${a.userId}`}>{a.firstName ?? 'No name'}</Link></h2>
          <p className="muted">{ACTIONS[a.action]} on {when(a.actionAt)}{a.actionReason ? `: ${a.actionReason}` : ''}</p>
          <blockquote>{a.message}</blockquote>
          <div className="actions">
            <WithReason label="Keep the decision" ask="Why?" run={(reason) => api(`appeals/${a.id}`, { decision: 'upheld', reason })} />
            <WithReason label="Overturn it" ask="Why?" run={(reason) => api(`appeals/${a.id}`, { decision: 'overturned', reason })} />
          </div>
        </article>
      ))}
    </Page>
  );
}

export function GrievancesPage() {
  const q = useList<AdminGrievanceRow>('grievances');
  return (
    <Page title="Complaints">
      <p className="muted">Indian law gives us 7 days to solve a complaint, and 2 hours when it is about an intimate image.</p>
      <State q={q} empty="No complaints are waiting." />
      {q.data?.items.map((g) => {
        const late = Date.parse(g.dueAt) < Date.now();
        return (
          <article key={g.id}>
            <h2>{CATEGORIES[g.category] ?? g.category} <Tag tone={late || g.category === 'intimate_image' ? 'bad' : undefined}>{late ? 'Overdue since' : 'Due'} {when(g.dueAt)}</Tag></h2>
            <p className="muted">From <Link to={`users/${g.userId}`}>{g.firstName ?? 'someone without a profile'}</Link>, {when(g.createdAt)}</p>
            <blockquote>{g.message}</blockquote>
            <WithReason label="Send answer" ask="Your answer. They read it in the app." minLength={10} run={(response) => api(`grievances/${g.id}`, { response })} />
          </article>
        );
      })}
    </Page>
  );
}
