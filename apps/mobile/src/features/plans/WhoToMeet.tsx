import type { Gender, MeDto } from '@mila/shared';
import { useState } from 'react';
import { View } from 'react-native';
import { Group, PressScale, Section, Segmented, T } from '../../components/ui';
import { useTheme } from '../../theme';

type Show = 'men' | 'women' | 'everyone';
const showToGenders: Record<Show, Gender[]> = { men: ['man'], women: ['woman'], everyone: ['man', 'woman', 'non_binary'] };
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

/** Men, women or everyone, and the age range: the two filters everyone has. */
export function useWho(me: MeDto) {
  const pr = me.preferences;
  const [show, setShow] = useState<Show>(pr ? gendersToShow(pr.showGenders) : me.profile.gender === 'woman' ? 'men' : 'women');
  const [ageMin, setAgeMin] = useState(pr?.ageMin ?? 21);
  const [ageMax, setAgeMax] = useState(pr?.ageMax ?? 32);
  return { value: { showGenders: showToGenders[show], ageMin, ageMax }, show, setShow, setAgeMin, setAgeMax };
}
export function WhoToMeet({ who }: { who: ReturnType<typeof useWho> }) {
  const { ageMin, ageMax } = who.value;
  return (
    <>
      <Section title="Show me">
        <Segmented options={[{ value: 'men', label: 'Men' }, { value: 'women', label: 'Women' }, { value: 'everyone', label: 'Everyone' }]} value={who.show} onChange={who.setShow} />
      </Section>
      <Section title={`Age range · ${ageMin} – ${ageMax}`}>
        <Group>
          <Stepper label="From" value={ageMin} min={18} max={ageMax} set={who.setAgeMin} />
          <Stepper label="To" value={ageMax} min={ageMin} max={99} set={who.setAgeMax} />
        </Group>
      </Section>
    </>
  );
}
