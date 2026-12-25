import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Linking } from 'react-native';
import { IconTile, Cell, Switch } from '../../components/ui';
import { askForPush } from '../../lib/firebase';
import { qk } from '../../state/queries';
import { brand } from '../../theme';
import { usePushState } from './usePush';

/** Notifications row on the You tab. Once answered, only the phone's settings can change the answer. */
export function PushCell() {
  const qc = useQueryClient();
  const state = usePushState();
  const tap = useMutation({
    mutationFn: async () => {
      if (state !== 'ask') return Linking.openSettings();
      const s = await askForPush();
      qc.setQueryData(qk.push, s);
      if (s === 'denied') await Linking.openSettings();
    },
  });
  if (state === 'none') return null;
  return <Cell left={<IconTile name="matches" bg={brand.tint} />} label="Notifications" right={<Switch on={state === 'on'} />} onPress={() => tap.mutate()} />;
}
