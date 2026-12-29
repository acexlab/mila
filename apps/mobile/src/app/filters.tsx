import { allows, applyPlan, FILTERS, Intent, IntentLabel, MATCH_QUESTIONS, MAX_SAME_ANSWERS, PlanLabel, RELIGIONS, type MatchAnswersDto, type MeDto, type PlanFilters, type PreferencesPatchInput } from '@mila/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { ApiError, backend, type Catalog } from '../api';
import { Icon } from '../components/Icon';
import { Bottom, Button, Cell, Chip, Group, Loading, NavBar, Section, Switch, T } from '../components/ui';
import { useWho, WhoToMeet } from '../features/plans/WhoToMeet';
import { qk, useCatalog, useMatchAnswers, useMe } from '../state/queries';
import { brand, useTheme } from '../theme';

/** Who someone meets, in Discover and in Live. A filter above their plan shows a lock and leads to the plans. */
export default function Filters() {
  const me = useMe();
  const cat = useCatalog();
  const mine = useMatchAnswers();
  if (!me.data || !cat.data || !mine.data) return <Loading />;
  // A new plan starts the form again, so filters that were saved earlier come back on.
  return <Form key={me.data.plan.current} me={me.data} cat={cat.data} mine={mine.data} />;
}

type Pick = { id: string | number; label: string };
function Chips({ options, value, onChange, max = Infinity }: { options: Pick[]; value: (string | number)[]; onChange: (v: never[]) => void; max?: number }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {options.map((o) => {
        const on = value.includes(o.id);
        const next = on ? value.filter((x) => x !== o.id) : [...value, o.id].slice(-max);
        return <Chip key={o.id} label={o.label} on={on} onPress={() => onChange(next as never[])} />;
      })}
    </View>
  );
}

function Form({ me, cat, mine }: { me: MeDto; cat: Catalog; mine: MatchAnswersDto }) {
  const { c } = useTheme();
  const qc = useQueryClient();
  const who = useWho(me);
  const plan = me.plan.current;
  const [f, setF] = useState<PlanFilters>(() => applyPlan(me.preferences!, plan));
  const set = <K extends keyof PlanFilters>(k: K) => (v: PlanFilters[K]) => setF((x) => ({ ...x, [k]: v }));
  const open = FILTERS.filter((x) => x.key && allows(plan, x.plan));
  const locked = FILTERS.filter((x) => x.key && !allows(plan, x.plan));
  const answered = MATCH_QUESTIONS.filter((q) => mine.answers[q.id]?.length).map((q) => ({ id: q.id, label: q.topic }));

  const save = useMutation({
    // Only what the plan includes, so saved filters from an earlier plan stay as they are.
    mutationFn: () => backend.savePreferences({ ...who.value, ...Object.fromEntries(open.map((x) => [x.key, f[x.key!]])) } as PreferencesPatchInput),
    onSuccess: async () => {
      await Promise.all([qk.me, qk.candidates].map((queryKey) => qc.invalidateQueries({ queryKey })));
      if (router.canGoBack()) router.back();
      else router.replace('/(tabs)/discover');
    },
  });

  const control: Record<keyof PlanFilters, () => ReactNode> = {
    cityIds: () => <Section title="City" foot="Choose none to meet people from all of Kerala."><Chips options={cat.cities.map((x) => ({ id: x.id, label: x.name }))} value={f.cityIds} onChange={set('cityIds')} max={20} /></Section>,
    intents: () => <Section title="They are looking for"><Chips options={Intent.map((i) => ({ id: i, label: IntentLabel[i] }))} value={f.intents} onChange={set('intents')} /></Section>,
    interestIds: () => <Section title="Interests" foot="They have at least one of these."><Chips options={cat.interests} value={f.interestIds} onChange={set('interestIds')} max={10} /></Section>,
    verifiedOnly: () => (
      <Section title="Photos" foot="Only people whose photos were compared with a selfie.">
        <Group><Cell first left={<Icon name="verified" size={24} />} label="Blue check only" right={<Switch on={f.verifiedOnly} />} onPress={() => set('verifiedOnly')(!f.verifiedOnly)} /></Group>
      </Section>
    ),
    religions: () => <Section title="Religion" foot="Finds only people who agreed to be found by it. Choose none to meet everyone."><Chips options={[...RELIGIONS]} value={f.religions} onChange={set('religions')} /></Section>,
    sameAnswers: () => (
      <Section title="Same answer as you" foot={answered.length ? `They answered these sign-up questions the way you did. Up to ${MAX_SAME_ANSWERS}.` : 'Answer the questions in You first.'}>
        <Chips options={answered} value={f.sameAnswers} onChange={set('sameAnswers')} max={MAX_SAME_ANSWERS} />
      </Section>
    ),
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <NavBar title="Filters" back="Back" />
      <ScrollView contentContainerStyle={{ padding: 20, gap: 18 }}>
        <T v="sub">These work in Discover and in Live, in both directions: you don't see people you filter out, and they don't see you.</T>
        <WhoToMeet who={who} />
        {open.map((x) => <View key={x.id}>{control[x.key!]()}</View>)}
        {locked.length ? (
          <Section title="More filters">
            <Group>
              {locked.map((x, i) => <Cell key={x.id} first={i === 0} left={<Icon name="lock" size={20} color={c.label2} />} label={x.label} value={PlanLabel[x.plan]} onPress={() => router.push('/plans')} />)}
            </Group>
          </Section>
        ) : null}
        {save.error ? <T v="foot" color={brand.red}>{ApiError.message(save.error)}</T> : null}
      </ScrollView>
      <Bottom><Button kind="warm" title="Save" loading={save.isPending} onPress={() => save.mutate()} /></Bottom>
    </View>
  );
}
