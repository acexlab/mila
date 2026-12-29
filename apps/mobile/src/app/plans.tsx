import { allows, FILTERS, Plan, PlanLabel } from '@mila/shared';
import { useQueryClient } from '@tanstack/react-query';
import { ScrollView, StyleSheet, View } from 'react-native';
import { backend } from '../api';
import { Icon } from '../components/Icon';
import { Button, Gradient, Group, Loading, NavBar, Pill, T } from '../components/ui';
import { planEnds } from '../features/plans/plans';
import { useMe } from '../state/queries';
import { brand, font, useTheme } from '../theme';

const NEW: Record<Plan, string> = { free: 'Filter by', premium: 'Everything in Free, and filter by', super_premium: 'Everything in Premium, and filter by' };

/** What each plan includes. There is no price or button to pay, because nothing is on sale yet. */
export default function Plans() {
  const { c } = useTheme();
  const qc = useQueryClient();
  const me = useMe();
  if (!me.data) return <Loading />;
  const { current, callsPerDay } = me.data.plan;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <NavBar title="Plans" back="Back" />
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
        <T style={{ fontFamily: font.display, fontSize: 30, lineHeight: 35, letterSpacing: -0.5 }} accessibilityRole="header">More calls, closer matches</T>
        <T v="sub">{me.data.plan.endsAt ? planEnds(me.data.plan) : "Premium and Super Premium aren't on sale yet. Here is what they will include."}</T>
        {Plan.map((p) => (
          <Group key={p} style={{ padding: 18, gap: 12 }}>
            {p === 'super_premium' ? <Gradient colors={brand.grad} style={styles.edge} /> : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <T v="title3">{PlanLabel[p]}</T>
              {p === current ? <Pill style={{ backgroundColor: c.fill }}><T v="foot" color={c.label}>Your plan</T></Pill> : null}
            </View>
            <Line icon="mic" text={`${callsPerDay[p]} voice calls a day`} strong />
            <T v="foot">{NEW[p]}</T>
            {FILTERS.filter((f) => f.plan === p).map((f) => <Line key={f.id} icon="check" text={f.label} />)}
            {backend.tryPlan && p !== current ? (
              <Button kind="grey" title={`Try ${PlanLabel[p]} in this demo`} onPress={() => { backend.tryPlan!(p); void qc.invalidateQueries(); }} />
            ) : null}
          </Group>
        ))}
        <T v="foot">{`Every plan has the same swipes and random chats. ${allows(current, 'premium') ? 'When your plan ends, your filters stay saved and you go back to Free.' : ''}`}</T>
      </ScrollView>
    </View>
  );
}

function Line({ icon, text, strong }: { icon: 'mic' | 'check'; text: string; strong?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Icon name={icon} size={18} color={brand.tint} />
      <T v={strong ? 'headline' : 'body'} style={{ flex: 1 }}>{text}</T>
    </View>
  );
}

const styles = StyleSheet.create({ edge: { position: 'absolute', left: 0, right: 0, top: 0, height: 4 } });
