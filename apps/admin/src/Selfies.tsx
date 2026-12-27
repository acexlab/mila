import type { AdminPage, AdminSelfieDto, AdminSelfieInput, AdminSelfieRow, SelfieRejectReason } from '@mila/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from './api';
import { Empty, go, Link, Page, Problem, State, Tag, waited } from './ui';

const REJECT: [SelfieRejectReason, string][] = [['pose', 'Wrong pose'], ['unclear', "Can't see the face"], ['not_same_person', 'Not the same person']];

export function SelfiesPage() {
  const q = useQuery({ queryKey: ['selfies'], queryFn: () => api<AdminPage<AdminSelfieRow>>('selfies') });
  return (
    <Page title="Selfies">
      <p className="muted">People who want the blue check. We promise to delete each selfie within 7 days, so start with the oldest. Opening one is recorded.</p>
      <State q={q} empty="No selfies are waiting." />
      <ul className="settings">{q.data?.items.map((s) => (
        <li key={s.id} className="setting"><Link to={`selfies/${s.id}`}>{s.firstName ?? 'No name'}</Link><span className="muted">Waiting {waited(s.submittedAt)}</span></li>
      ))}</ul>
    </Page>
  );
}

export function SelfiePage({ id }: { id: string }) {
  const qc = useQueryClient();
  const [broken, setBroken] = useState(false);
  // Every load is written to the audit log and the photos must stay the ones on screen, so load once and keep nothing.
  const q = useQuery({ queryKey: ['selfie', id], queryFn: () => api<AdminSelfieDto>(`selfies/${id}`), staleTime: Infinity, gcTime: 0, refetchOnWindowFocus: false, refetchOnReconnect: false });
  const decide = useMutation({
    mutationFn: (b: AdminSelfieInput) => api(`selfies/${id}`, b),
    onSuccess: () => {
      go('selfies');
      return qc.invalidateQueries({ predicate: (x) => x.queryKey[0] !== 'selfie' });
    },
  });
  const s = q.data;
  if (!s) return <Page title="Selfie" back={['selfies', 'Selfies']}>{q.error ? <Problem error={q.error} /> : <Empty>Loading…</Empty>}</Page>;
  return (
    <Page title="Is this the same person?" back={['selfies', 'Selfies']}>
      <p>We asked for this pose: <strong>{s.pose.emoji} {s.pose.title}.</strong> {s.pose.how}</p>
      <p className="muted">
        <Link to={`users/${s.userId}`}>See their profile</Link>, waiting {waited(s.submittedAt)}{s.rejectedBefore ? <> <Tag tone="warn">Rejected {s.rejectedBefore} {s.rejectedBefore === 1 ? 'time' : 'times'} before</Tag></> : null}
      </p>
      <div className="compare">
        <figure><img src={s.selfieUrl} alt="The selfie" onError={() => setBroken(true)} /><figcaption>Selfie</figcaption></figure>
        {s.photos.map((p, i) => <figure key={p.id}><img src={p.url} alt={`Profile photo ${i + 1}`} onError={() => setBroken(true)} /><figcaption>Profile photo {i + 1}</figcaption></figure>)}
      </div>
      {broken ? <p className="problem" role="alert">A picture didn't load, so you can't decide yet. Reload the page.</p> : null}
      <Problem error={decide.error} />
      <div className="actions">
        <button type="button" className="main" disabled={decide.isPending || broken || !s.photos.length} onClick={() => decide.mutate({ decision: 'approve', photoIds: s.photos.map((p) => p.id) })}>Same person in every photo</button>
        {REJECT.map(([reason, label]) => <button key={reason} type="button" className="bad" disabled={decide.isPending || broken} onClick={() => decide.mutate({ decision: 'reject', reason })}>{label}</button>)}
      </div>
      <p className="muted">The selfie is deleted right after you decide. They see the result in the app, and never your name.</p>
    </Page>
  );
}
