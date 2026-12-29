import { RELIGIONS, type MatchAnswersDto } from '@mila/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { ApiError, backend } from '../../api';
import { Icon } from '../../components/Icon';
import { Bottom, Button, Chip, Group, Loading, NavBar, Progress, Switch, T } from '../../components/ui';
import { qk, useMatchAnswers } from '../../state/queries';
import { brand, font, useTheme } from '../../theme';

/** Optional, with its own consent: unlike the private answers, other people can filter by this one. */
export default function Religion() {
  const saved = useMatchAnswers();
  const { edit } = useLocalSearchParams<{ edit?: string }>();
  if (!saved.data) return <Loading />;
  return <Form saved={saved.data} editing={edit === '1'} />;
}

function Form({ saved, editing }: { saved: MatchAnswersDto; editing: boolean }) {
  const { c } = useTheme();
  const qc = useQueryClient();
  const [agree, setAgree] = useState(saved.religion !== null);
  const [religion, setReligion] = useState(saved.religion);
  const keep = agree && religion !== null;
  const save = useMutation({
    mutationFn: async () => {
      if (keep) await backend.saveReligion(religion);
      else if (saved.religion) await backend.deleteReligion();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: qk.matchAnswers });
      if (editing) router.back();
      else router.push('/(onboarding)/consent');
    },
  });
  const removing = editing && !keep && saved.religion !== null;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <NavBar back={editing ? 'You' : ''} title={editing ? 'Religion' : undefined} />
      <ScrollView contentContainerStyle={{ padding: 20, gap: 18 }}>
        {editing ? null : <Progress step={5.75} />}
        <View style={{ gap: 8 }}>
          <T style={{ fontFamily: font.display, fontSize: 30, lineHeight: 35, letterSpacing: -0.5 }} accessibilityRole="header">Your religion, if you like</T>
          <T v="sub">Some people want to meet someone who shares theirs. It is never written on your profile, and this part is optional.</T>
        </View>
        <Group>
          <Pressable onPress={() => setAgree((a) => !a)} accessibilityRole="switch" accessibilityState={{ checked: agree }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 }}>
            <Icon name="eye" size={20} color={c.label2} />
            <T v="sub" color={c.label} style={{ flex: 1 }}>People with Super Premium may choose who they meet by religion. Someone who uses that filter can work out my answer. I can delete it any time in You.</T>
            <Switch on={agree} />
          </Pressable>
        </Group>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, opacity: agree ? 1 : 0.35 }} pointerEvents={agree ? 'auto' : 'none'} aria-hidden={!agree}>
          {RELIGIONS.map((r) => <Chip key={r.id} label={r.label} on={religion === r.id} warm onPress={agree ? () => setReligion(religion === r.id ? null : r.id) : undefined} />)}
        </View>
        {save.error ? <T v="foot" color={brand.red}>{ApiError.message(save.error)}</T> : null}
      </ScrollView>
      <Bottom>
        <Button kind={removing ? 'red' : 'warm'} title={removing ? 'Delete My Answer' : editing ? 'Save' : keep ? 'Continue' : 'Skip'} loading={save.isPending} onPress={() => save.mutate()} />
      </Bottom>
    </View>
  );
}
