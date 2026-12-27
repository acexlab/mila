import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SELFIE_POSES } from '@mila/shared';
import { mockBackend as b } from '../api/mock-backend';
import PhotoCheck from '../app/photo-check';
import { checkText, PhotoCheckCard } from '../features/photo-check/PhotoCheckCard';
import { ThemeProvider } from '../theme';

const mockCamera = jest.fn(async () => 'file:///selfie.jpg' as string | null);
jest.mock('../lib/photos', () => ({ takeSelfie: () => mockCamera() }));
jest.mock('../api', () => ({ ...jest.requireActual('../api/errors'), backend: jest.requireActual('../api/mock-backend').mockBackend }));
// The real sheet needs the native gesture handler.
jest.mock('../components/Sheet', () => ({ Sheet: ({ open, children }: { open: boolean; children: React.ReactNode }) => (open ? children : null) }));
jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn(), canGoBack: () => true, replace: jest.fn() } }));

const show = (ui: React.ReactElement) =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
      <ThemeProvider scheme="light">
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { gcTime: Infinity }, mutations: { gcTime: Infinity } } })}>{ui}</QueryClientProvider>
      </ThemeProvider>
    </SafeAreaProvider>,
  );
const status = async () => (await b.me()).photoCheck.status;

describe('photo check', () => {
  it('asks for consent first, shows the pose, and sends only what the person confirmed', async () => {
    const started = jest.spyOn(b, 'startPhotoCheck');
    await show(<PhotoCheck />);
    await fireEvent.press(screen.getByText('Show My Pose'));
    expect(started).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText(/MILA staff may compare my selfie/));
    await fireEvent.press(screen.getByText('Show My Pose'));
    await fireEvent.press(await screen.findByText('Take Selfie'));
    const { pose } = await started.mock.results[0]!.value;
    expect(await screen.findByText(new RegExp(SELFIE_POSES[pose as keyof typeof SELFIE_POSES].how))).toBeTruthy();
    expect(await status()).toBe('none');
    await fireEvent.press(await screen.findByText('Send Selfie'));
    await waitFor(async () => expect(await status()).toBe('in_review'));
    await b.deletePhotoCheck();
    expect(await status()).toBe('none');
  });

  it('is hidden while the server has it switched off, but can still be taken back', async () => {
    await show(<PhotoCheckCard check={{ enabled: false, status: 'none', reason: null }} />);
    expect(screen.queryByText('Get the blue check')).toBeNull();
    await screen.unmount();
    await show(<PhotoCheckCard check={{ enabled: false, status: 'rejected', reason: 'pose' }} />);
    expect(screen.queryByText('Try Again')).toBeNull();
    expect(screen.getByText('Remove My Photo Check')).toBeTruthy();
  });

  it('explains each result', () => {
    expect(checkText({ enabled: true, status: 'rejected', reason: 'not_same_person' }).body).toMatch(/didn't match/);
    expect(checkText({ enabled: true, status: 'verified', reason: null }).button).toBeUndefined();
    expect(checkText({ enabled: true, status: 'photos_changed', reason: null }).button).toBe('Take a New Selfie');
  });

  it('the demo has people with and without the badge', async () => {
    const { profiles } = await b.candidates();
    expect(new Set(profiles.map((p) => p.verified))).toEqual(new Set([true, false]));
  });
});
