import type { AdminUserDto, StaffRole } from '@mila/shared';
import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from './api';
import { PersonPremium } from './People';
import { ACTIONS, CONTEXTS, isAdmin, Link, Page, Problem, REASONS, STATUS, Tag, useChange, WithReason, when } from './ui';

export const StatusTag = ({ u }: { u: Pick<AdminUserDto, 'status' | 'liveRestricted'> }) => (
  <Tag tone={u.status === 'active' ? (u.liveRestricted ? 'warn' : 'good') : 'bad'}>{u.status === 'active' && u.liveRestricted ? 'Live turned off' : (STATUS[u.status] ?? u.status)}</Tag>
);

/** Who someone is: photos, profile and history. Used on a report and on the person's own page. */
export function Profile({ u, onPhoto, picked }: { u: AdminUserDto; onPhoto?: (id: string) => void; picked?: string }) {
  return (
    <section>
      <h2>{u.firstName ?? 'No name'}{u.age ? `, ${u.age}` : ''} <StatusTag u={u} /></h2>
      <p className="muted">{[u.city, u.gender?.replace('_', '-'), `joined ${when(u.createdAt)}`, `last seen ${when(u.lastActiveAt)}`].filter(Boolean).join(' · ')}</p>
      <div className="photos">
        {u.photos.map((p) => {
          const img = p.url ? <img src={p.url} alt={`Photo, ${p.state}`} loading="lazy" /> : <span>No image</span>;
          const cls = `photo ${p.state} ${picked === p.id ? 'picked' : ''}`;
          return onPhoto && p.state !== 'rejected'
            ? <button key={p.id} type="button" className={cls} aria-pressed={picked === p.id} onClick={() => onPhoto(p.id)}>{img}</button>
            : <div key={p.id} className={cls}>{img}</div>;
        })}
      </div>
      {u.bio ? <p>{u.bio}</p> : null}
      {u.prompts.length ? <dl>{u.prompts.map((p) => <div key={p.question}><dt>{p.question}</dt><dd>{p.answer}</dd></div>)}</dl> : null}
      {u.actions.length ? (
        <>
          <h3>Earlier decisions</h3>
          <ul className="plain">{u.actions.map((a) => (
            <li key={a.id}><strong>{ACTIONS[a.action]}</strong>{a.expiresAt ? ` until ${when(a.expiresAt)}` : ''}<br /><span className="muted">{when(a.createdAt)} by {a.by ?? 'the automatic rules'}{a.reason ? `: ${a.reason}` : ''}</span></li>
          ))}</ul>
        </>
      ) : null}
      {u.reports.length ? (
        <>
          <h3>Reports about them</h3>
          <ul className="plain">{u.reports.map((r) => <li key={r.id}><Link to={`reports/${r.id}`}>{REASONS[r.reason as keyof typeof REASONS]}</Link> <span className="muted">{CONTEXTS[r.context]}, {when(r.createdAt)}, {(STATUS[r.status] ?? r.status).toLowerCase()}</span></li>)}</ul>
        </>
      ) : null}
    </section>
  );
}

export function UserPage({ id, role }: { id: string; role: StaffRole }) {
  const q = useQuery({ queryKey: ['user', id], queryFn: () => api<AdminUserDto>(`users/${id}`) });
  const [phone, setPhone] = useState<string | null>(null);
  if (!q.data) return <Page title="Person">{q.error ? <Problem error={q.error} /> : <p className="empty">Loading…</p>}</Page>;
  const u = q.data;
  const act = (action: string) => (reason: string) => api(`users/${id}/actions`, { action, reason });
  const ask = 'Why? Other staff see this. The person does not.';
  return (
    <Page title={u.firstName ?? 'Person'}>
      <Profile u={u} />
      {u.status === 'deleted' ? null : (
        <section>
          <h2>Decide</h2>
          <div className="actions">
            {u.status === 'banned' ? (isAdmin(role) ? <WithReason label="Lift the ban" ask={ask} run={act('unban')} /> : <p className="muted">Only an admin can lift a ban.</p>) : (
              <>
                {u.status === 'restricted' || u.liveRestricted ? <WithReason label="Lift restrictions" ask={ask} run={act('clear')} /> : null}
                <WithReason label="Warn" ask={ask} run={act('warn')} />
                {!u.liveRestricted ? <WithReason label="Turn off Live" ask={ask} run={act('restrict_live')} /> : null}
                {u.status === 'active' ? <WithReason label="Restrict account" ask={ask} run={act('restrict_all')} /> : null}
                <WithReason label="Ban" tone="bad" ask={ask} run={act('ban')} />
              </>
            )}
          </div>
        </section>
      )}
      {isAdmin(role) ? <PersonPremium id={id} status={u.status} /> : null}
      {isAdmin(role) ? (
        <section>
          <h2>Admin only</h2>
          <p className="muted">Both of these are written to the audit log.</p>
          <div className="actions">
            {phone ? <p>Phone: <strong>{phone}</strong></p> : <WithReason label="Show phone number" ask="Why do you need it?" run={async (reason) => setPhone((await api<{ phone: string }>(`users/${id}/phone`, { reason })).phone)} />}
            {['deleted', 'banned'].includes(u.status) ? null : <WithReason label="Delete account for them" tone="bad" ask="How did they ask, and how did you check it is them? This can't be undone." run={(reason) => api(`users/${id}/delete`, { reason })} />}
          </div>
        </section>
      ) : null}
    </Page>
  );
}

export function FindPage() {
  const [d, setD] = useState('');
  const find = useChange(async () => {
    const r = await api<{ userId: string }>('users/find', { phone: `+91${d.replace(/\D/g, '').slice(-10)}` });
    location.hash = `/users/${r.userId}`;
  });
  return (
    <Page title="Find a person" back={['people', 'People']}>
      <p>For people who write to us and can't open the app. Searches are written to the audit log.</p>
      <form className="reason" onSubmit={(e: FormEvent) => { e.preventDefault(); find.mutate(); }}>
        <label>Indian mobile number<input type="tel" value={d} onChange={(e) => setD(e.target.value)} placeholder="98470 12345" required /></label>
        <Problem error={find.error} />
        <button type="submit" className="main" disabled={find.isPending}>Find</button>
      </form>
    </Page>
  );
}
