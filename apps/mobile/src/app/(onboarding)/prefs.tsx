import { Gender, GenderLabel, Intent, IntentLabel } from '@mila/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import type { MeDto } from '@mila/shared';
import { ApiError, backend, type Catalog } from '../../api';
import { Bottom, Button, Chip, Group, Loading, NavBar, PressScale, Progress, Section, Segmented, T } from '../../components/ui';
import { qk, useCatalog, useMe } from '../../state/queries';
import { brand, useTheme } from '../../theme';

type Show = 'men' | 'women' | 'everyone';
const showToGenders: Record<Show, (typeof Gender)[number][]> = { men: ['man'], women: ['woman'], everyone: ['man', 'woman', 'non_binary'] };
const gendersToShow = (g: string[]): Show => (g.length > 1 ? 'everyone' : g[0] === 'man' ? 'men' : 'women');

function Stepper({ label, value, set, min, max }: { label: string; value: number; set: (n: number) => void; min: number; max: number }) {
  const { c } = useTheme();
  const btn = (d: number, t: string) => (
    <PressScale onPress={() => set(Math.min(max, Math.max(min, value + d)))} accessibilityLabel={`${label} ${d > 0 ? 'up' : 'down'}`}
      style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c.fill, alignItems: 'center', justifyContent: 'center' }}>
      <T v="headline">{t}</T>
    </PressScale>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 8 }}>
      <T style={{ flex: 1 }}>{label}</T>
      {btn(-1, '−')}
      <T v="headline" style={{ minWidth: 28, textAlign: 'center' }} accessibilityLiveRegion="polite">{value}</T>
      {btn(1, '+')}
    </View>
  );
}

export default function Prefs() {
  const me = useMe();
  const cat = useCatalog();
  if (!me.data || !cat.data) return <Loading />;
  return <PrefsForm me={me.data} cat={cat.data} />;
}

function PrefsForm({ me, cat }: { me: MeDto; cat: Catalog }) {
  const { c } = useTheme();
  const { edit } = useLocalSearchParams<{ edit?: string }>();
  const editing = edit === '1';
  const qc = useQueryClient();
  const pr = me.preferences;
  const [gender, setGender] = useState<(typeof Gender)[number]>((me.profile.gender as (typeof Gender)[number]) ?? 'man');
  const [show, setShow] = useState<Show>(pr ? gendersToShow(pr.showGenders) : me.profile.gender === 'woman' ? 'men' : 'women');
  const [ageMin, setAgeMin] = useState(pr?.ageMin ?? 21);
  const [ageMax, setAgeMax] = useState(pr?.ageMax ?? 32);
  const [intent, setIntent] = useState<(typeof Intent)[number]>((me.profile.intent as (typeof Intent)[number]) ?? 'long_term');
  const [city, setCity] = useState<number | null>(me.profile.cityId);

  const save = useMutation({
    mutationFn: async () => {
      await backend.saveProfile({ gender, intent, cityId: city ?? undefined });
      await backend.savePreferences({ showGenders: showToGenders[show], ageMin, ageMax, intents: [], cityIds: city ? [city] : [] });
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: qk.me });
      await qc.invalidateQueries({ queryKey: qk.candidates });
      if (editing) router.back();
      else router.push('/(onboarding)/questions');
    },
  });

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <NavBar title={editing ? 'Preferences' : undefined} back={editing ? 'Back' : ''} />
      <ScrollView contentContainerStyle={{ padding: 20, gap: 18 }}>
        {editing ? null : <Progress step={4} />}
        <T v="large" accessibilityRole="header">Who do you want to meet?</T>
        <Section title="I am">
          <Segmented options={Gender.map((g) => ({ value: g, label: GenderLabel[g] }))} value={gender} onChange={setGender} />
        </Section>
        <Section title="Show me">
          <Segmented options={[{ value: 'men', label: 'Men' }, { value: 'women', label: 'Women' }, { value: 'everyone', label: 'Everyone' }]} value={show} onChange={setShow} />
        </Section>
        <Section title={`Age range · ${ageMin} – ${ageMax}`}>
          <Group>
            <Stepper label="From" value={ageMin} min={18} max={ageMax} set={setAgeMin} />
            <Stepper label="To" value={ageMax} min={ageMin} max={60} set={setAgeMax} />
          </Group>
        </Section>
        <Section title="Looking for">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {Intent.map((i) => <Chip key={i} label={IntentLabel[i]} on={intent === i} onPress={() => setIntent(i)} />)}
          </View>
        </Section>
        <Section title="Area" foot="We show your city, never your exact location.">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {cat.cities.map((x) => <Chip key={x.id} label={x.name} on={city === x.id} onPress={() => setCity(x.id)} />)}
          </View>
        </Section>
        {save.error ? <T v="foot" color={brand.red}>{ApiError.message(save.error)}</T> : null}
      </ScrollView>
      <Bottom>
        <Button kind="warm" title={editing ? 'Save' : 'Continue'} disabled={!city} loading={save.isPending} onPress={() => save.mutate()} />
      </Bottom>
    </View>
  );
}
