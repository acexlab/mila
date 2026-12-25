import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { ApiError, backend } from '../../api';
import { Bottom, Button, Group, NavBar, Progress, Switch, T } from '../../components/ui';
import { Icon, type IconName } from '../../components/Icon';
import { LegalLinks } from '../../features/legal/LegalLinks';
import { qk, useMe } from '../../state/queries';
import { brand, useTheme } from '../../theme';

const RULES: [string, string, IconName, string][] = [
  ['Be kind', 'Treat every match, call and chat like a real conversation.', 'heart', brand.tint],
  ['Leave any time', 'End any call or chat instantly. No explanation needed.', 'end', brand.red],
  ['Never recorded', 'Audio calls are never recorded or stored.', 'mic', brand.ink2],
  ['Report anything', 'Reports go to a real person, and serious ones go first.', 'flag', brand.blue],
];

/** Also shown when the legal documents change (CONSENT_REQUIRED). */
export default function Consent() {
  const { c } = useTheme();
  const qc = useQueryClient();
  const me = useMe();
  const [agree, setAgree] = useState(false);
  const accept = useMutation({
    mutationFn: () => backend.acceptConsents(),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: qk.me });
      router.replace('/');
    },
  });
  const updated = !!me.data?.profile.completedAt;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <NavBar back={updated ? undefined : ''} />
      <ScrollView contentContainerStyle={{ padding: 20, gap: 18 }}>
        {updated ? null : <Progress step={5} />}
        <T v="large" accessibilityRole="header">{updated ? 'We updated our terms' : 'A few ground rules'}</T>
        {RULES.map(([t, d, i, bg]) => (
          <View key={t} style={{ flexDirection: 'row', gap: 14, alignItems: 'flex-start' }}>
            <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={i} size={20} color="#fff" />
            </View>
            <View style={{ flex: 1 }}>
              <T v="headline">{t}</T>
              <T v="sub">{d}</T>
            </View>
          </View>
        ))}
        <LegalLinks />
        <Group>
          <Pressable onPress={() => setAgree((a) => !a)} accessibilityRole="switch" accessibilityState={{ checked: agree }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 }}>
            <T v="sub" color={c.label} style={{ flex: 1 }}>I'm 18+ and agree to the Terms, Privacy Notice and Community Guidelines.</T>
            <Switch on={agree} />
          </Pressable>
        </Group>
        {accept.error ? <T v="foot" color={brand.red}>{ApiError.message(accept.error)}</T> : null}
      </ScrollView>
      <Bottom>
        <Button kind="warm" title="Start Meeting People" disabled={!agree} loading={accept.isPending} onPress={() => accept.mutate()} />
      </Bottom>
    </View>
  );
}
