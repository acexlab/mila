import { LEGAL_DOCS, legalText, type LegalDoc } from '@mila/shared';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Group, Loading, NavBar, T } from '../../components/ui';
import { useLegal } from '../../state/queries';
import { useTheme } from '../../theme';

/** Terms, Privacy Notice and Community Guidelines. Open to people who haven't signed in yet. */
export default function Legal() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { doc } = useLocalSearchParams<{ doc: LegalDoc }>();
  const legal = useLegal();
  if (!Object.hasOwn(LEGAL_DOCS, doc)) return <Redirect href="/" />;
  if (legal.isPending) return <Loading />;
  // Without a connection, the copy inside the app is better than nothing.
  const d = legal.data?.texts[doc] ?? LEGAL_DOCS[doc];
  const t = (s: string) => legalText(s, legal.data?.contact ?? null);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <NavBar back="Back" />
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14, paddingBottom: insets.bottom + 32 }}>
        <T v="large" accessibilityRole="header">{d.title}</T>
        <T v="foot">Version {d.version}</T>
        {d.draft ? <Group style={{ padding: 14 }}><T v="sub">Draft for testing. A lawyer has not approved this text yet.</T></Group> : null}
        {d.sections.map((s, i) => (
          <View key={i} style={{ gap: 10 }}>
            {s.heading ? <T v="title3" accessibilityRole="header" style={{ marginTop: 10 }}>{s.heading}</T> : null}
            {s.blocks.map((b, j) => 'p' in b ? <T key={j}>{t(b.p)}</T> : (
              <View key={j} style={{ gap: 8 }}>
                {b.list.map((item) => (
                  <View key={item} style={{ flexDirection: 'row', gap: 10 }}>
                    <T accessible={false}>•</T>
                    <T style={{ flex: 1 }}>{t(item)}</T>
                  </View>
                ))}
              </View>
            ))}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
