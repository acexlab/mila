import type { AdminOverviewDto, AdminSessionDto } from '@mila/shared';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AuditPage, SettingsPage } from './Admin';
import { api, ApiError, whenSignedOut } from './api';
import { Login } from './Login';
import { AppealsPage, GrievancesPage, PhotosPage } from './Queues';
import { ReportPage, ReportsPage } from './Reports';
import { HomePage, PeoplePage, PremiumPage } from './People';
import { StaffPage } from './Staff';
import { isAdmin, Link } from './ui';
import { SelfiePage, SelfiesPage } from './Selfies';
import { FindPage, UserPage } from './User';
import './style.css';

const client = new QueryClient({ defaultOptions: { queries: { staleTime: 10_000, retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status >= 400 && e.status < 500) } } });

function useRoute() {
  const read = () => location.hash.replace(/^#\/?/, '') || 'home';
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const f = () => {
      setRoute(read());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  return route;
}

function Nav({ me, route, onOut }: { me: AdminSessionDto; route: string; onOut: () => void }) {
  const o = useQuery({ queryKey: ['overview'], queryFn: () => api<AdminOverviewDto>('overview'), refetchInterval: 30_000 }).data;
  const items: [string, string, number?, boolean?][] = [
    ...(isAdmin(me.role) ? ([['home', 'Overview'], ['people', 'People'], ['premium', 'Premium']] as [string, string][]) : []),
    ['reports', 'Reports', o?.reports, !!o?.urgentReports], ['photos', 'Photos', o?.photos], ['selfies', 'Selfies', o?.selfies], ['appeals', 'Appeals', o?.appeals], ['grievances', 'Complaints', o?.grievances, !!o?.overdueGrievances],
    ...(isAdmin(me.role) ? ([['settings', 'Settings'], ['audit', 'Audit log']] as [string, string][]) : []),
    ...(me.role === 'super_admin' ? ([['staff', 'Staff']] as [string, string][]) : []),
  ];
  const at = route.split('/')[0];
  const section = at === 'find' || at === 'users' ? 'people' : at === 'home' && !isAdmin(me.role) ? 'reports' : at;
  return (
    <nav aria-label="Sections">
      <strong className="brand">MILA admin</strong>
      {items.map(([to, label, n, hot]) => <Link key={to} to={to} className={section === to ? 'on' : ''}>{label}{n ? <span className={`count ${hot ? 'hot' : ''}`}>{n}</span> : null}</Link>)}
      <button type="button" className="quiet" onClick={() => void api('logout', {}).finally(onOut)}>Sign out {me.username}</button>
    </nav>
  );
}

function Screen({ me, route }: { me: AdminSessionDto; route: string }) {
  const [page, id] = route.split('/');
  if (page === 'home') return isAdmin(me.role) ? <HomePage /> : <ReportsPage closed={false} />;
  if (page === 'reports') return id && id !== 'closed' ? <ReportPage key={id} id={id} /> : <ReportsPage closed={id === 'closed'} />;
  if (page === 'users' && id) return <UserPage key={id} id={id} role={me.role} />;
  if (page === 'photos') return <PhotosPage />;
  if (page === 'selfies') return id ? <SelfiePage key={id} id={id} /> : <SelfiesPage />;
  if (page === 'appeals') return <AppealsPage />;
  if (page === 'grievances') return <GrievancesPage />;
  if (me.role === 'super_admin' && page === 'staff') return <StaffPage />;
  if (isAdmin(me.role)) {
    if (page === 'people') return <PeoplePage key={id} status={id} />;
    if (page === 'premium') return <PremiumPage tab={id} />;
    if (page === 'find') return <FindPage />;
    if (page === 'settings') return <SettingsPage />;
    if (page === 'audit') return <AuditPage />;
  }
  return <main><h1>Page not found</h1><p><Link to="reports">Go to reports</Link></p></main>;
}

function App() {
  const route = useRoute();
  const [me, setMe] = useState<AdminSessionDto | null | undefined>(undefined);
  const out = () => {
    client.clear();
    setMe(null);
  };
  useEffect(() => {
    whenSignedOut(out);
    api<AdminSessionDto>('session').then(setMe, () => setMe(null));
  }, []);
  if (me === undefined) return null;
  if (!me) return <Login onDone={setMe} />;
  return <div className="shell"><Nav me={me} route={route} onOut={out} /><Screen me={me} route={route} /></div>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><QueryClientProvider client={client}><App /></QueryClientProvider></StrictMode>);
