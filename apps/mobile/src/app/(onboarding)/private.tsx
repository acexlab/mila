import { PRIVATE_QUESTIONS, type Answers, type MatchAnswersDto } from '@mila/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { ApiError, backend } from '../../api';
import { Icon } from '../../components/Icon';
import { Bottom, Button, Chip, Group, Loading, NavBar, Progress, Switch, T } from '../../components/ui';
import { qk, useMatchAnswers } from '../../state/queries';
import { brand, font, useTheme } from '../../theme';

/** Optional. Nothing can be answered before the consent switch is on, and turning it off deletes the answers. */
export default function Private() {
  const saved = useMatchAnswers();
  const { edit } = useLocalSearchParams<{ edit?: string }>();
  if (!saved.data) return <Loading />;
  return <Form saved={saved.data} editing={edit === '1'} />;
}

function Form({ saved, editing }: { saved: MatchAnswersDto; editing: boolean }) {
  const { c } = useTheme();
  const qc = useQueryClient();
  const [agree, setAgree] = useState(saved.privateAnswers !== null);
  const [answers, setAnswers] = useState<Answers>(saved.privateAnswers ?? {});
  const rows = PRIVATE_QUESTIONS.filter((q) => answers[q.id]?.length).map((q) => ({ questionId: q.id, optionIds: answers[q.id]! }));
  const keep = agree && rows.length > 0;
  const save = useMutation({
    mutationFn: async () => {
      if (keep) await backend.savePrivateAnswers(rows);
      else if (saved.privateAnswers) await backend.deletePrivateAnswers();
    },
    onSuccess: async () => {
      await Promise.all([qk.matchAnswers, qk.candidates].map((queryKey) => qc.invalidateQueries({ queryKey })));
      if (editing) router.back();
      else router.push('/(onboarding)/religion');
    },
  });
  const removing = editing && !keep && saved.privateAnswers !== null;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <NavBar back={editing ? 'You' : ''} title={editing ? 'Private answers' : undefined} />
      <ScrollView contentContainerStyle={{ padding: 20, gap: 18 }}>
        {editing ? null : <Progress step={5.5} />}
        <View style={{ gap: 8 }}>
          <T style={{ fontFamily: font.display, fontSize: 30, lineHeight: 35, letterSpacing: -0.5 }} accessibilityRole="header">Four things we keep to ourselves</T>
          <T v="sub">These help us choose who you meet. They never appear on your profile, and nobody you meet sees them, even after you match. This part is optional.</T>
        </View>
        <Group>
          <Pressable onPress={() => setAgree((a) => !a)} accessibilityRole="switch" accessibilityState={{ checked: agree }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 }}>
            <Icon name="lock" size={20} color={c.label2} />
            <T v="sub" color={c.label} style={{ flex: 1 }}>MILA may use my answers about children, faith, smoking and drinking to match me. I can delete them any time in You.</T>
            <Switch on={agree} />
          </Pressable>
        </Group>
        {PRIVATE_QUESTIONS.map((q) => (
          <View key={q.id} style={{ gap: 10, opacity: agree ? 1 : 0.35 }} pointerEvents={agree ? 'auto' : 'none'} aria-hidden={!agree}>
            <View>
              <T v="headline">{q.title}</T>
              {q.hint ? <T v="foot">{q.hint}</T> : null}
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {q.options.map((o) => {
                const on = !!answers[q.id]?.includes(o.id);
                return <Chip key={o.id} label={o.label} on={on} warm onPress={agree ? () => setAnswers((a) => ({ ...a, [q.id]: on ? [] : [o.id] })) : undefined} />;
              })}
            </View>
          </View>
        ))}
        {save.error ? <T v="foot" color={brand.red}>{ApiError.message(save.error)}</T> : null}
      </ScrollView>
      <Bottom>
        <Button kind={removing ? 'red' : 'warm'} title={removing ? 'Delete My Private Answers' : editing ? 'Save' : keep ? 'Continue' : 'Skip'} loading={save.isPending} onPress={() => save.mutate()} />
      </Bottom>
    </View>
  );
}
