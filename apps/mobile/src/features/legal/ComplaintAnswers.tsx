import { useQuery } from '@tanstack/react-query';
import { View } from 'react-native';
import { backend } from '../../api';
import { Group, T } from '../../components/ui';
import { dayMonth } from '../../lib/format';
import { qk } from '../../state/queries';

/** Earlier complaints and the grievance officer's answers. */
export function ComplaintAnswers() {
  const list = useQuery({ queryKey: qk.grievances, queryFn: () => backend.grievances() });
  if (!list.data?.length) return null;
  return (
    <View style={{ gap: 8 }}>
      <T v="sect">Your messages</T>
      {list.data.map((g) => (
        <Group key={g.id} style={{ padding: 14, gap: 6 }}>
          <T v="foot">{dayMonth(g.createdAt)}</T>
          <T v="sub" numberOfLines={3}>{g.message}</T>
          <T>{g.response ?? 'Waiting for an answer'}</T>
        </Group>
      ))}
    </View>
  );
}
