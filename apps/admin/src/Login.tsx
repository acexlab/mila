import type { AdminLoginDto, AdminSessionDto } from '@mila/shared';
import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from './api';
import { Problem } from './ui';

export function Login({ onDone }: { onDone: (s: AdminSessionDto) => void }) {
  const [f, setF] = useState({ username: '', password: '', code: '', newPassword: '' });
  const [enroll, setEnroll] = useState<{ secret: string; uri: string } | null>(null);
  const login = useMutation({
    mutationFn: () => api<AdminLoginDto>('login', { username: f.username, password: f.password, code: f.code || undefined, newPassword: (enroll && f.newPassword) || undefined }),
    onSuccess: (r) => (r.step === 'enroll' ? setEnroll(r) : onDone(r)),
  });
  const set = (k: keyof typeof f) => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    login.mutate();
  };
  const code = (
    <label>Code from your authenticator app
      <input {...set('code')} inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required={!!enroll} />
    </label>
  );
  return (
    <main className="login">
      <h1>MILA admin</h1>
      <form onSubmit={submit}>
        {enroll ? (
          <>
            <h2>Set up your account</h2>
            <p>1. Add MILA to an authenticator app such as Google Authenticator. On this phone, <a href={enroll.uri}>open your authenticator app</a>. On another device, type this key:</p>
            <p className="key">{enroll.secret.match(/.{4}/g)!.join(' ')}</p>
            <p>2. Enter the code it shows, and choose your own password.</p>
            {code}
            <label>New password
              <input type="password" {...set('newPassword')} autoComplete="new-password" minLength={12} required />
              <small>At least 12 characters</small>
            </label>
          </>
        ) : (
          <>
            <label>Username<input {...set('username')} autoComplete="username" autoCapitalize="none" required /></label>
            <label>Password<input type="password" {...set('password')} autoComplete="current-password" required /></label>
            {code}
            <p className="muted">Leave the code empty the first time you sign in.</p>
          </>
        )}
        <Problem error={login.error} />
        <button type="submit" className="main" disabled={login.isPending}>{enroll ? 'Finish setup' : 'Sign in'}</button>
      </form>
    </main>
  );
}
