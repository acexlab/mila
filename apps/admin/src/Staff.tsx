import type { AdminPage, AdminStaffRow, StaffRole } from '@mila/shared';
import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent, type ReactNode } from 'react';
import { api } from './api';
import { Page, Problem, State, Tag, useChange, when } from './ui';

const ROLES: Record<StaffRole, [label: string, can: string]> = {
  moderator: ['Moderator', 'Reports, photos, selfies, appeals and complaints'],
  admin: ['Admin', 'Also all people, phone numbers, premium, settings and the audit log'],
  super_admin: ['Super admin', 'Everything, and adds or removes staff'],
};
type Given = { username: string; password: string | null };

const RolePicker = ({ value, onChange }: { value: StaffRole; onChange: (r: StaffRole) => void }) => (
  <fieldset>
    <legend>What they can do</legend>
    {(Object.keys(ROLES) as StaffRole[]).map((r) => (
      <label key={r} className="choice"><input type="radio" name="role" checked={value === r} onChange={() => onChange(r)} /><span><strong>{ROLES[r][0]}</strong><small>{ROLES[r][1]}</small></span></label>
    ))}
  </fieldset>
);

/** Every change asks for a new code from your own authenticator app. */
function Confirm({ label, tone, children, run, done, cancel }: { label: string; tone?: 'bad'; children?: ReactNode; run: (code: string) => Promise<unknown>; done?: () => void; cancel: () => void }) {
  const [code, setCode] = useState('');
  const save = useChange(run, done);
  return (
    <form className="reason" onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(code, { onError: () => setCode('') }); }}>
      {children}
      <label>Code from your own authenticator app<input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required /></label>
      <Problem error={save.error} />
      <div className="row">
        <button type="submit" className={tone ?? 'main'} disabled={save.isPending || code.length !== 6}>{label}</button>
        <button type="button" className="quiet" onClick={cancel}>Cancel</button>
      </div>
    </form>
  );
}

function Person({ s, onGiven }: { s: AdminStaffRow; onGiven: (g: Given) => void }) {
  const [open, setOpen] = useState<'role' | 'reset' | 'disable' | null>(null);
  const [role, setRole] = useState(s.role);
  const off = s.status === 'disabled';
  const change = (body: object) => async (code: string) => {
    const r = await api<Given>(`staff/${s.id}`, { ...body, code });
    if (r.password) onGiven(r);
  };
  const close = () => setOpen(null);
  return (
    <article>
      <h2>{s.username}{s.you ? ' (you)' : ''} <Tag tone={off ? 'bad' : s.status === 'invited' ? 'warn' : 'good'}>{off ? 'Switched off' : s.status === 'invited' ? 'Has not signed in yet' : ROLES[s.role][0]}</Tag></h2>
      <p className="muted">{s.status === 'active' ? '' : `${ROLES[s.role][0]}, `}added {when(s.createdAt)}, last sign-in {when(s.lastSignInAt)}</p>
      {s.you ? <p className="muted">Only another super admin can change your account.</p> : open === null ? (
        <div className="actions">
          {off ? null : <button type="button" onClick={() => { setRole(s.role); setOpen('role'); }}>Change role</button>}
          <button type="button" onClick={() => setOpen('reset')}>{off ? 'Let them back in' : 'New password'}</button>
          {off ? null : <button type="button" className="bad" onClick={() => setOpen('disable')}>Switch off</button>}
        </div>
      ) : open === 'role' ? (
        <Confirm label="Change role" run={change({ action: 'role', role })} done={close} cancel={close}><RolePicker value={role} onChange={setRole} /></Confirm>
      ) : open === 'reset' ? (
        <Confirm label={off ? 'Let them back in' : 'Make a new password'} run={change({ action: 'reset' })} done={close} cancel={close}><p>They are signed out, get a temporary password and set up their authenticator app again.</p></Confirm>
      ) : (
        <Confirm label="Switch off" tone="bad" run={change({ action: 'disable' })} done={close} cancel={close}><p>They are signed out at once and can't sign in. What they did stays in the audit log.</p></Confirm>
      )}
    </article>
  );
}

export function StaffPage() {
  const q = useQuery({ queryKey: ['staff'], queryFn: () => api<AdminPage<AdminStaffRow>>('staff') });
  const [adding, setAdding] = useState(false);
  const [username, setUsername] = useState('');
  const [role, setRole] = useState<StaffRole>('moderator');
  const [given, setGiven] = useState<Given | null>(null);
  return (
    <Page title="Staff">
      {given ? (
        <section role="status">
          <h2>Temporary password for {given.username}</h2>
          <p className="key">{given.password}</p>
          <p>Copy it now, it is shown only once. Give it to them privately. On this website they sign in with it, leave the code empty, and then choose their own password.</p>
          <button type="button" onClick={() => setGiven(null)}>I have copied it</button>
        </section>
      ) : null}
      {adding ? (
        <section>
          <h2>Add someone</h2>
          <Confirm
            label="Add" cancel={() => setAdding(false)} done={() => { setAdding(false); setUsername(''); setRole('moderator'); }}
            run={async (code) => setGiven(await api<Given>('staff', { username, role, code }))}
          >
            <label>Username<input value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} required pattern="[a-z0-9._\-]{2,40}" title="2 to 40 letters, digits, dots or dashes" autoCapitalize="none" autoComplete="off" /></label>
            <RolePicker value={role} onChange={setRole} />
          </Confirm>
        </section>
      ) : <p><button type="button" className="main" onClick={() => setAdding(true)}>Add someone</button></p>}
      <State q={q} empty="No staff yet." />
      {q.data?.items.map((s) => <Person key={s.id} s={s} onGiven={(g) => { setGiven(g); window.scrollTo(0, 0); }} />)}
    </Page>
  );
}
