import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as SecureStore from 'expo-secure-store';
import { Button, Group, T } from '../../components/ui';
import { askForPush } from '../../lib/firebase';
import { qk } from '../../state/queries';
import { usePushState } from './usePush';

const LATER = 'mila.push.later';

/** Asks in our own words first. The phone's own question appears only after a tap, because it can be shown just once. */
export function PushPrompt() {
  const qc = useQueryClient();
  const state = usePushState();
  const later = useQuery({ queryKey: [...qk.push, 'later'], queryFn: async () => (await SecureStore.getItemAsync(LATER)) === '1' });
  const hide = async () => {
    await SecureStore.setItemAsync(LATER, '1');
    qc.setQueryData([...qk.push, 'later'], true);
  };
  const ask = useMutation({
    mutationFn: askForPush,
    onSuccess: async (s) => {
      qc.setQueryData(qk.push, s);
      if (s !== 'on') await hide();
    },
  });
  if (state !== 'ask' || later.data !== false) return null;
  return (
    <Group style={{ padding: 18, gap: 10 }}>
      <T v="headline" accessibilityRole="header">Know when someone writes</T>
      <T v="sub">We tell you about new matches and messages. Names and messages never show on your lock screen.</T>
      <Button kind="warm" title="Turn On Notifications" loading={ask.isPending} onPress={() => ask.mutate()} />
      <Button kind="plain" title="Not Now" onPress={() => void hide()} />
    </Group>
  );
}
