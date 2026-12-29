import { Gender, GenderLabel, Intent, IntentLabel } from '@mila/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import type { MeDto } from '@mila/shared';
import { ApiError, backend, type Catalog } from '../../api';
import { Bottom, Button, Chip, Loading, NavBar, Progress, Section, Segmented, T } from '../../components/ui';
import { useWho, WhoToMeet } from '../../features/plans/WhoToMeet';
import { qk, useCatalog, useMe } from '../../state/queries';
import { brand, useTheme } from '../../theme';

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
  const who = useWho(me);
  const [gender, setGender] = useState<(typeof Gender)[number]>((me.profile.gender as (typeof Gender)[number]) ?? 'man');
  const [intent, setIntent] = useState<(typeof Intent)[number]>((me.profile.intent as (typeof Intent)[number]) ?? 'long_term');
  const [city, setCity] = useState<number | null>(me.profile.cityId);

  const save = useMutation({
    mutationFn: async () => {
      await backend.saveProfile({ gender, intent, cityId: city ?? undefined });
      if (!editing) await backend.savePreferences(who.value);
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
      <NavBar title={editing ? 'About you' : undefined} back={editing ? 'Back' : ''} />
      <ScrollView contentContainerStyle={{ padding: 20, gap: 18 }}>
        {editing ? null : <Progress step={4} />}
        <T v="large" accessibilityRole="header">{editing ? 'The basics' : 'Who do you want to meet?'}</T>
        <Section title="I am">
          <Segmented options={Gender.map((g) => ({ value: g, label: GenderLabel[g] }))} value={gender} onChange={setGender} />
        </Section>
        {editing ? null : <WhoToMeet who={who} />}
        <Section title="I am looking for">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {Intent.map((i) => <Chip key={i} label={IntentLabel[i]} on={intent === i} onPress={() => setIntent(i)} />)}
          </View>
        </Section>
        <Section title="I live in" foot="We show your city, never your exact location.">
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
