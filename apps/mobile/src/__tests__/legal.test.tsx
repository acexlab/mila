import { LEGAL_DOCS, LEGAL_VERSIONS } from '@mila/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { type ReactNode } from 'react';
import { Linking } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { backend } from '../api';
import Consent from '../app/(onboarding)/consent';
import You from '../app/(tabs)/you';
import Legal from '../app/legal/[doc]';
import { NoticeCard } from '../features/safety/NoticeCard';
import { ThemeProvider } from '../theme';

const mockPush = jest.fn();
let mockParams: { doc?: string } = {};
jest.mock('expo-router', () => ({
  router: { push: (...a: unknown[]) => mockPush(...a), replace: jest.fn(), back: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => mockParams,
}));
jest.mock('../state/session', () => ({ useSession: () => ({ signOut: jest.fn(), ended: jest.fn() }) }));
jest.mock('../api', () => {
  const { mockBackend } = jest.requireActual('../api/mock-backend');
  return { ...jest.requireActual('../api/errors'), backend: mockBackend };
});

// The real sheet needs native gestures, which Jest doesn't have.
jest.mock('../components/Sheet', () => ({ Sheet: ({ open, children }: { open: boolean; children: unknown }) => (open ? children : null) }));

const show = (ui: ReactNode) =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
      <ThemeProvider scheme="light">
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { gcTime: 0 } } })}>{ui}</QueryClientProvider>
      </ThemeProvider>
    </SafeAreaProvider>,
  );

/** The server's text wins over the one inside the app, because consent is recorded for the server's version. */
const withContact = () =>
  jest.spyOn(backend, 'legal').mockResolvedValue({
    versions: LEGAL_VERSIONS, contact: { operator: 'Acme', officer: 'R. Nair', email: 'help@example.com' },
    texts: { ...LEGAL_DOCS, terms: { ...LEGAL_DOCS.terms, title: 'Newer Terms' } },
  });

beforeEach(() => mockPush.mockClear());
afterEach(() => jest.restoreAllMocks());

describe('legal texts', () => {
  it('shows a document with the grievance officer filled in, marked as a draft', async () => {
    mockParams = { doc: 'privacy' };
    withContact();
    await show(<Legal />);
    expect(await screen.findByText('Privacy Notice')).toBeTruthy();
    expect(await screen.findByText(/R\. Nair, at help@example\.com/)).toBeTruthy();
    expect(screen.getByText(/Draft/)).toBeTruthy();
    expect(screen.queryByText(/\{\{/)).toBeNull();
  });

  it('shows the text the server has, not an older one from the app', async () => {
    mockParams = { doc: 'terms' };
    withContact();
    await show(<Legal />);
    expect(await screen.findByText('Newer Terms')).toBeTruthy();
  });

  it('opens each document from the consent screen before agreeing', async () => {
    await show(<Consent />);
    for (const [label, doc] of [['Terms of Service', 'terms'], ['Privacy Notice', 'privacy'], ['Community Guidelines', 'guidelines']]) {
      await fireEvent.press(await screen.findByText(label!));
      expect(mockPush).toHaveBeenLastCalledWith(`/legal/${doc}`);
    }
  });

  it('opens each document from You, and shows whom to contact', async () => {
    withContact();
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await show(<You />);
    await fireEvent.press(await screen.findByText('Privacy Notice'));
    expect(mockPush).toHaveBeenCalledWith('/legal/privacy');
    await fireEvent.press(await screen.findByText('R. Nair'));
    expect(open).toHaveBeenCalledWith('mailto:help@example.com');
  });
});

describe('account notices', () => {
  const at = '2026-12-20T06:00:00.000Z';
  it('explains a restriction and sends one appeal', async () => {
    const appeal = jest.spyOn(backend, 'appeal').mockResolvedValue(undefined);
    await show(<NoticeCard notice={{ kind: 'all', at, until: '2026-12-27T06:00:00.000Z', appeal: 'none' }} />);
    expect(screen.getByText(/until 27 December/i)).toBeTruthy();
    await fireEvent.press(screen.getByText('Appeal This Decision'));
    await fireEvent.changeText(await screen.findByLabelText('Your appeal'), 'This was a mistake, please check.');
    await fireEvent.press(screen.getByText('Send Appeal'));
    await waitFor(() => expect(appeal).toHaveBeenCalledWith('This was a mistake, please check.'));
  });
  it('offers no appeal while one is open, or when there is no decision behind it', async () => {
    await show(<NoticeCard notice={{ kind: 'live', at, until: null, appeal: 'open' }} />);
    expect(screen.getByText(/reviewing your appeal/i)).toBeTruthy();
    expect(screen.queryByText('Appeal This Decision')).toBeNull();
  });
  it('shows a warning without an appeal', async () => {
    await show(<NoticeCard notice={{ kind: 'warning', at, until: null, appeal: 'unavailable' }} />);
    expect(screen.getByText(/warning/i)).toBeTruthy();
    expect(screen.queryByText('Appeal This Decision')).toBeNull();
  });
});

it('shows the answer to an earlier complaint', async () => {
  jest.spyOn(backend, 'grievances').mockResolvedValue([
    { id: 'g', category: 'account', message: 'Please help', status: 'resolved', dueAt: '2026-12-27T06:00:00.000Z', createdAt: '2026-12-20T06:00:00.000Z', response: 'This is fixed now.' },
  ]);
  await show(<You />);
  await fireEvent.press(await screen.findByText('Help and grievances'));
  expect(await screen.findByText('This is fixed now.')).toBeTruthy();
});
