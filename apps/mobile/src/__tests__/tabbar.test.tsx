import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { TabBar } from '../components/TabBar';
import { ThemeProvider } from '../theme';

const routes = ['discover', 'live', 'matches', 'you'].map((name) => ({ key: `${name}-k`, name }));

describe('tab shell', () => {
  it('renders the 4 tabs and navigates on press', async () => {
    const navigateToTab = jest.fn();
    const emitter = { emit: jest.fn(() => ({ defaultPrevented: false })) };
    await render(
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
        <ThemeProvider scheme="light">
          <TabBar state={{ index: 0, routes }} emitter={emitter as never} navigateToTab={navigateToTab} descriptors={{} as never} insets={{ top: 0, left: 0, right: 0, bottom: 34 }} />
        </ThemeProvider>
      </SafeAreaProvider>,
    );
    for (const label of ['Discover', 'Live', 'Matches', 'You']) expect(await screen.findByLabelText(label)).toBeTruthy();
    expect(screen.getByLabelText('Discover').props.accessibilityState).toEqual({ selected: true });
    await fireEvent.press(screen.getByLabelText('Live'));
    expect(navigateToTab).toHaveBeenCalledWith('live-k');
  });
});
