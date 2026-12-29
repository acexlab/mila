import type { AdminPremiumDto, AdminStatsDto, AdminUserRow, AdminUsersDto, AdminUsersQuery, PaidPlan, PremiumState } from '@mila/shared';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent, type ReactNode } from 'react';
import { api } from './api';
import { day, Link, Page, Problem, State, Tag, useChange, WithReason, when } from './ui';
import { StatusTag } from './User';

const rupees = (n: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n);

// ---------------------------------------------------------------- overview
function Figure({ n, label, to }: { n: number | string; label: string; to?: string }) {
  const body = <><strong>{n}</strong><span>{label}</span></>;
  return <li>{to ? <Link to={to}>{body}</Link> : <div>{body}</div>}</li>;
}
export function HomePage() {
  const q = useQuery({ queryKey: ['stats'], queryFn: () => api<AdminStatsDto>('stats'), refetchInterval: 60_000 });
  if (!q.data) return <Page title="Overview">{q.error ? <Problem error={q.error} /> : <p className="empty">Loading…</p>}</Page>;
  const { people: p, week: w, premium: m } = q.data;
  return (
    <Page title="Overview">
      <h2>People</h2>
      <ul className="figures">
        <Figure n={p.total} label="accounts" to="people" />
        <Figure n={p.finished} label="finished sign-up" />
        <Figure n={p.newToday} label="joined today" />
        <Figure n={p.newThisWeek} label="joined in 7 days" />
        <Figure n={p.activeToday} label="used the app today" />
        <Figure n={p.activeThisWeek} label="used it in 7 days" />
        <Figure n={p.restricted} label="restricted" to="people/limited" />
        <Figure n={p.banned} label="banned" to="people/banned" />
      </ul>
      <h2>Last 7 days</h2>
      <ul className="figures">
        <Figure n={w.matches} label="new matches" />
        <Figure n={w.audio} label="voice calls" />
        <Figure n={w.chats} label="random chats" />
      </ul>
      <h2>Premium</h2>
      <ul className="figures">
        <Figure n={m.active} label="have a paid plan" to="premium" />
        <Figure n={m.super} label="of them Super Premium" to="premium/super" />
        <Figure n={m.ending} label="end within 7 days" to="premium/ending" />
        <Figure n={m.ended} label="ended or cancelled" to="premium/ended" />
        <Figure n={rupees(m.rupeesThisMonth)} label="recorded this month" />
      </ul>
    </Page>
  );
}

// ---------------------------------------------------------------- lists
const PREMIUM: Record<PremiumState, string> = { active: 'Premium', ended: 'Premium ended', cancelled: 'Premium cancelled', never: 'No premium' };
const PLAN: Record<PaidPlan, string> = { premium: 'Premium', super_premium: 'Super Premium' };
export const PremiumTag = ({ p }: { p: { state: PremiumState; plan: PaidPlan | null } }) => <Tag tone={p.state === 'active' ? 'good' : p.state === 'never' ? undefined : 'warn'}>{p.plan ? PLAN[p.plan] : PREMIUM[p.state]}</Tag>;

function useUsers(f: Omit<AdminUsersQuery, 'cursor'>) {
  const query = new URLSearchParams(Object.entries(f).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, String(v)]));
  return useInfiniteQuery({
    queryKey: ['users', query.toString()], initialPageParam: '', getNextPageParam: (p: AdminUsersDto) => p.nextCursor,
    queryFn: ({ pageParam }) => api<AdminUsersDto>(`users?${new URLSearchParams([...query, ...(pageParam ? [['cursor', pageParam]] : [])])}`),
  });
}
function UserTable({ q, empty, last, cell }: { q: ReturnType<typeof useUsers>; empty: string; last: string; cell: (u: AdminUserRow) => ReactNode }) {
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  const total = q.data?.pages[0]?.total ?? 0;
  return (
    <>
      <State q={{ isPending: q.isPending, error: q.error, data: { items } }} empty={empty} />
      {items.length ? (
        <>
          <p className="muted" role="status">{total === 1 ? '1 person' : `${total} people`}</p>
          <div className="table"><table>
            <thead><tr><th>Name</th><th>City</th><th>Account</th><th>Last seen</th><th>{last}</th></tr></thead>
            <tbody>{items.map((u) => (
              <tr key={u.userId}>
                <td><Link to={`users/${u.userId}`}>{u.firstName ?? 'No name yet'}</Link>{u.age ? `, ${u.age}` : ''}</td>
                <td>{u.city ?? ''}</td>
                <td>{u.status === 'active' && !u.finished ? <Tag>Sign-up not finished</Tag> : <StatusTag u={u} />}</td>
                <td>{when(u.lastActiveAt)}</td>
                <td>{cell(u)}</td>
              </tr>
            ))}</tbody>
          </table></div>
        </>
      ) : null}
      {q.hasNextPage ? <button type="button" onClick={() => void q.fetchNextPage()} disabled={q.isFetchingNextPage}>Show more</button> : null}
    </>
  );
}

const STATUSES: [NonNullable<AdminUsersQuery['status']>, string][] = [
  ['active', 'Active'], ['unfinished', 'Sign-up not finished'], ['limited', 'Restricted'], ['banned', 'Banned'], ['deleted', 'Deleted'],
];
export function PeoplePage({ status }: { status?: string }) {
  const start = STATUSES.find(([k]) => k === status)?.[0];
  const [name, setName] = useState('');
  const [f, setF] = useState<Omit<AdminUsersQuery, 'cursor'>>({ status: start });
  const cities = useQuery({ queryKey: ['cities'], queryFn: () => api<{ id: number; name: string }[]>('cities'), staleTime: Infinity });
  const q = useUsers(f);
  return (
    <Page title="People">
      <p><Link to="find">Find by phone number</Link></p>
      <form className="filters" onSubmit={(e: FormEvent) => { e.preventDefault(); setF({ ...f, q: name.trim() || undefined }); }}>
        <label>First name<input type="search" maxLength={20} value={name} onChange={(e) => { setName(e.target.value); if (!e.target.value) setF({ ...f, q: undefined }); }} /></label>
        <label>Account
          <select value={f.status ?? ''} onChange={(e) => setF({ ...f, status: (e.target.value || undefined) as AdminUsersQuery['status'] })}>
            <option value="">All</option>{STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <label>City
          <select value={f.city ?? ''} onChange={(e) => setF({ ...f, city: Number(e.target.value) || undefined })}>
            <option value="">All</option>{cities.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <button type="submit" className="main">Search</button>
      </form>
      <UserTable q={q} empty="Nobody fits these filters." last="Premium" cell={(u) => (u.premium.state === 'never' ? '' : <PremiumTag p={u.premium} />)} />
    </Page>
  );
}

const TABS = [['active', 'Have a plan'], ['super', 'Super Premium'], ['ending', 'End within 7 days'], ['ended', 'Ended or cancelled'], ['never', 'Never had it']] as const;
export function PremiumPage({ tab = 'active' }: { tab?: string }) {
  const on = TABS.find(([k]) => k === tab)?.[0] ?? 'active';
  const q = useUsers({ premium: on });
  return (
    <Page title="Premium">
      <p className="note">Premium opens more filters and more calls a day, Super Premium opens all of them. The app can't take payments yet, so here you add time for people who paid you directly or get it free. Open a person to add time or cancel. When the time is over, they go back to Free by themselves. You can change the calls a day in Settings.</p>
      <div className="tabs">{TABS.map(([k, l]) => <Link key={k} to={`premium/${k}`} className={k === on ? 'on' : ''}>{l}</Link>)}</div>
      <UserTable q={q} empty="Nobody is in this list." last={on === 'never' ? 'Joined' : 'Ends'} cell={(u) => (on === 'never' ? day(u.createdAt) : <>{day(u.premium.endsAt)}{on === 'super' ? null : <> <PremiumTag p={u.premium} /></>}</>)} />
    </Page>
  );
}

// ---------------------------------------------------------------- one person's premium
function GivePremium({ id, active }: { id: string; active: boolean }) {
  const blank = () => ({ id: crypto.randomUUID(), plan: 'premium', kind: 'paid', days: '30', rupees: '', reference: '', reason: '' });
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(blank);
  const set = (k: keyof typeof f) => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });
  const save = useChange(
    () => api(`users/${id}/premium`, {
      id: f.id, plan: f.plan, days: Number(f.days), reason: f.reason.trim() || 'Payment received',
      paid: f.kind === 'paid' ? { rupees: Number(f.rupees), reference: f.reference.trim() } : undefined,
    }),
    () => { setOpen(false); setF(blank()); },
  );
  if (!open) return <button type="button" onClick={() => setOpen(true)}>{active ? 'Add time' : 'Give premium'}</button>;
  return (
    <form className="reason" onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(); }}>
      <label>Plan
        <select value={f.plan} onChange={(e) => setF({ ...f, plan: e.target.value })}>
          {Object.entries(PLAN).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </label>
      <fieldset>
        <legend className="hidden">Paid or free</legend>
        <label className="choice"><input type="radio" name="kind" checked={f.kind === 'paid'} onChange={() => setF({ ...f, kind: 'paid' })} />They paid</label>
        <label className="choice"><input type="radio" name="kind" checked={f.kind === 'free'} onChange={() => setF({ ...f, kind: 'free' })} />Free</label>
      </fieldset>
      <label>Days<input type="number" min={1} max={366} required {...set('days')} />{active ? <small>{f.plan === 'premium' ? 'Comes after the time they already have.' : 'Super Premium runs first. Premium days they still have come after it.'}</small> : null}</label>
      {f.kind === 'paid' ? (
        <>
          <label>Amount in rupees<input type="number" min={1} max={100000} step="0.01" required {...set('rupees')} /></label>
          <label>Payment reference<input required minLength={2} maxLength={80} {...set('reference')} /><small>For example the UPI transaction number. Each one can be used once.</small></label>
        </>
      ) : null}
      <label>{f.kind === 'paid' ? 'Note (optional)' : 'Why free?'}<input required={f.kind === 'free'} minLength={3} maxLength={500} {...set('reason')} /></label>
      <Problem error={save.error} />
      <div className="row">
        <button type="submit" className="main" disabled={save.isPending}>{active ? 'Add time' : 'Give premium'}</button>
        <button type="button" className="quiet" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  );
}
export function PersonPremium({ id, status }: { id: string; status: string }) {
  const q = useQuery({ queryKey: ['premium', id], queryFn: () => api<AdminPremiumDto>(`users/${id}/premium`) });
  if (!q.data) return <section><h2>Premium</h2>{q.error ? <Problem error={q.error} /> : <p className="muted">Loading…</p>}</section>;
  const p = q.data;
  const active = p.state === 'active';
  return (
    <section>
      <h2>Premium <PremiumTag p={p} /></h2>
      {p.superEndsAt && p.superEndsAt !== p.endsAt ? <p>Super Premium until {day(p.superEndsAt)}, then Premium until {day(p.endsAt)}</p>
        : p.endsAt ? <p>{active ? 'Until' : 'Ended'} {day(p.endsAt)}</p> : null}
      <div className="actions">
        {['banned', 'deleted'].includes(status) ? null : <GivePremium id={id} active={active} />}
        {active ? <WithReason label="Cancel premium now" tone="bad" ask="Why? It ends at once, and this does not send any money back." run={(reason) => api(`users/${id}/premium/cancel`, { reason })} /> : null}
      </div>
      {p.history.length ? (
        <>
          <h3>History</h3>
          <ul className="plain">{p.history.map((h) => (
            <li key={h.id}>
              <strong>{h.kind === 'cancelled' ? 'Cancelled' : `${h.plan ? PLAN[h.plan] : ''}, ${h.days} ${h.days === 1 ? 'day' : 'days'}, ${h.rupees === null ? 'free' : `paid ${rupees(h.rupees)}`}`}</strong>{h.reference ? ` (${h.reference})` : ''}
              <br /><span className="muted">{when(h.createdAt)} by {h.by ?? 'staff'}: {h.note}</span>
            </li>
          ))}</ul>
        </>
      ) : null}
    </section>
  );
}
