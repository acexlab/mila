import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { brand, font, useTheme } from '../theme';
import { Icon, type IconName } from './Icon';

const TABS: Record<string, { label: string; icon: IconName }> = {
  discover: { label: 'Discover', icon: 'discover' },
  live: { label: 'Live', icon: 'live' },
  matches: { label: 'Matches', icon: 'matches' },
  you: { label: 'You', icon: 'you' },
};

/** Blurred iOS-style tab bar (prototype `.tabbar`), with an unread dot on Matches. */
export function TabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const { c, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 8), borderTopColor: c.sep }]}>
      <BlurView intensity={70} tint={isDark ? 'dark' : 'light'} style={[StyleSheet.absoluteFill, { backgroundColor: c.bar }]} />
      {state.routes.map((r, i) => {
        const t = TABS[r.name];
        if (!t) return null;
        const on = state.index === i;
        const color = on ? brand.tint : c.label2;
        return (
          <Pressable
            key={r.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={t.label}
            testID={`tab-${r.name}`}
            style={styles.tab}
            onPress={() => {
              const e = emitter.emit({ type: 'tabPress', target: r.key, canPreventDefault: true });
              if (!on && !e.defaultPrevented) {
                void Haptics.selectionAsync();
                navigateToTab(r.key);
              }
            }}
          >
            <Icon name={t.icon} size={26} color={color} />
            <Text style={{ fontFamily: on ? font.semibold : font.medium, fontSize: 10, color }}>{t.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 6, overflow: 'hidden' },
  tab: { flex: 1, alignItems: 'center', gap: 2, minHeight: 44, justifyContent: 'center' },
});
