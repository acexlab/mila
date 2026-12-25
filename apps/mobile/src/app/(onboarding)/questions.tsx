import {
  MAX_PRIORITIES, MIN_MATCH_ANSWERS, questionsFor, recapLine,
  type Answers, type MatchAnswersDto, type MatchQuestion, type MeDto,
} from '@mila/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeInRight } from 'react-native-reanimated';
import { ApiError, backend } from '../../api';
import { Icon } from '../../components/Icon';
import { Bottom, Button, Group, Loading, NavBar, Progress, T } from '../../components/ui';
import { Option } from '../../features/questions/Option';
import { qk, useMatchAnswers, useMe } from '../../state/queries';
import { brand, font, useTheme } from '../../theme';

const ADVANCE_MS = 260;

/** The personal questions, one at a time, then read back so the person can mark what matters most. */
export default function Questions() {
  const me = useMe();
  const saved = useMatchAnswers();
  const { edit } = useLocalSearchParams<{ edit?: string }>();
  if (!me.data || !saved.data) return <Loading />;
  return <Flow me={me.data} saved={saved.data} editing={edit === '1'} />;
}

function Flow({ me, saved, editing }: { me: MeDto; saved: MatchAnswersDto; editing: boolean }) {
  const { c, reduceMotion } = useTheme();
  const qc = useQueryClient();
  const [list] = useState(() => questionsFor({ intent: me.profile.intent, interestSlugs: me.interests.map((i) => i.slug) }));
  const [answers, setAnswers] = useState<Answers>(saved.answers);
  const [stars, setStars] = useState<string[]>(saved.priorities);
  // Resume at the first open question. Editing starts from the list of answers.
  const firstOpen = list.findIndex((q) => !saved.answers[q.id]);
  const hasSome = Object.keys(saved.answers).length > 0;
  const [at, setAt] = useState((editing && hasSome) || firstOpen < 0 ? list.length : firstOpen);
  /** Changing one answer from the list goes straight back to the list. */
  const [single, setSingle] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  // Only the questions that still apply: interests or intent may have changed since.
  const answered = list.filter((q) => answers[q.id]?.length);
  const body = (a: Answers, s: string[]) => {
    const rows = list.filter((q) => a[q.id]?.length);
    return { answers: rows.map((q) => ({ questionId: q.id, optionIds: a[q.id]! })), priorities: s.filter((id) => rows.some((q) => q.id === id)) };
  };
  const save = useMutation({
    mutationFn: () => backend.saveMatchAnswers(body(answers, stars)),
    onSuccess: async () => {
      await Promise.all([qk.matchAnswers, qk.me, qk.candidates, qk.matches].map((queryKey) => qc.invalidateQueries({ queryKey })));
      if (editing) router.back();
      else router.push('/(onboarding)/private');
    },
  });

  const step = (n: number, a: Answers) => {
    const next = single ? list.length : n;
    setSingle(false);
    setAt(next);
    // Halfway saves, so closing the app doesn't lose everything. The server still asks for the rest.
    const count = Object.keys(body(a, []).answers).length;
    if (!editing && n > at && (count === 4 || count === MIN_MATCH_ANSWERS - 1)) void backend.saveMatchAnswers(body(a, [])).catch(() => undefined);
  };
  const pick = (q: MatchQuestion, id: string) => {
    if (timer.current) return; // already moving on
    const cur = answers[q.id] ?? [];
    if (q.max > 1) {
      const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id].slice(-q.max);
      setAnswers({ ...answers, [q.id]: next });
      return;
    }
    const a = { ...answers, [q.id]: [id] };
    setAnswers(a);
    timer.current = setTimeout(() => {
      timer.current = null;
      step(at + 1, a);
    }, ADVANCE_MS);
  };
  const back = () => {
    if (timer.current) return;
    if (single) return step(list.length, answers);
    if (at > 0 && !(editing && at === list.length)) return setAt(at - 1);
    if (router.canGoBack()) router.back();
    else router.replace('/(onboarding)/prefs');
  };

  const q = list[at];
  if (q) {
    const because = me.interests.find((i) => q.interests?.includes(i.slug));
    const picked = answers[q.id] ?? [];
    const skippable = answered.length + (list.length - at - 1) >= MIN_MATCH_ANSWERS || editing;
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <NavBar back="" onBack={back} title={single ? undefined : `${at + 1} of ${list.length}`} />
        <ScrollView contentContainerStyle={{ padding: 20, gap: 18, flexGrow: 1 }}>
          {editing ? null : <Progress step={4 + at / list.length} />}
          <Animated.View key={q.id} entering={reduceMotion ? undefined : FadeInRight.duration(260)} style={{ gap: 22 }}>
            <View style={{ gap: 8 }}>
              {because ? <T v="sub">You picked {because.label}, so tell us more.</T> : null}
              <T style={styles.question} accessibilityRole="header">{q.title.replace('{name}', me.profile.firstName ?? 'you')}</T>
              {q.hint ? <T v="sub">{q.hint}</T> : null}
            </View>
            <View style={{ gap: 10 }} accessibilityRole={q.max > 1 ? undefined : 'radiogroup'}>
              {q.options.map((o) => <Option key={o.id} label={o.label} on={picked.includes(o.id)} multi={q.max > 1} onPress={() => pick(q, o.id)} />)}
            </View>
          </Animated.View>
        </ScrollView>
        <Bottom>
          {picked.length || !skippable ? <Button kind="warm" title="Continue" disabled={!picked.length} onPress={() => step(at + 1, answers)} /> : null}
          {skippable && !picked.length ? <Button kind="plain" title="Skip This One" textColor={c.label2} onPress={() => step(at + 1, answers)} /> : null}
        </Bottom>
      </View>
    );
  }

  const enough = editing || answered.length >= MIN_MATCH_ANSWERS;
  const skipped = list.filter((x) => !answers[x.id]?.length);
  const change = (id: string) => { setSingle(true); setAt(list.findIndex((x) => x.id === id)); };
  const star = (id: string) => setStars((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length < MAX_PRIORITIES ? [...s, id] : s));
  const starred = stars.filter((id) => answered.some((x) => x.id === id));
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <NavBar back={editing ? 'You' : ''} onBack={back} title={editing ? 'Your answers' : undefined} />
      <ScrollView contentContainerStyle={{ padding: 20, gap: 18 }}>
        {editing ? null : <Progress step={5} />}
        <View style={{ gap: 8 }}>
          <T style={styles.question} accessibilityRole="header">This is you, {me.profile.firstName}</T>
          <T v="sub">Tap the heart on up to {MAX_PRIORITIES} you'd most like to share with someone. They count most when we choose who you meet.</T>
        </View>
        <Group>
          {answered.map((x, i) => {
            const on = starred.includes(x.id);
            return (
              <View key={x.id} style={styles.line}>
                {i ? <View style={[styles.sep, { backgroundColor: c.sep }]} /> : null}
                <Pressable onPress={() => change(x.id)} style={{ flex: 1, paddingVertical: 14, paddingLeft: 16 }} accessibilityRole="button" accessibilityHint="Change this answer">
                  <T style={{ fontFamily: on ? font.semibold : font.body }}>{recapLine(x, answers[x.id]!)}</T>
                </Pressable>
                <Pressable onPress={() => star(x.id)} style={styles.star} accessibilityRole="checkbox" accessibilityLabel={`${x.topic} matters most`} accessibilityState={{ checked: on, disabled: !on && starred.length >= MAX_PRIORITIES }}>
                  <Icon name="heart" size={24} color={on ? brand.tint : c.fill2} />
                </Pressable>
              </View>
            );
          })}
        </Group>
        {skipped.length ? (
          <View style={{ gap: 6 }}>
            <T v="foot" style={{ paddingHorizontal: 4 }}>{enough ? 'Still open' : `Answer ${MIN_MATCH_ANSWERS - answered.length} more to continue`}</T>
            <Group>
              {skipped.map((x, i) => (
                <Pressable key={x.id} onPress={() => change(x.id)} accessibilityRole="button" style={{ paddingHorizontal: 16, paddingVertical: 14 }}>
                  {i ? <View style={[styles.sep, { backgroundColor: c.sep }]} /> : null}
                  <T color={brand.tint}>{x.topic}</T>
                </Pressable>
              ))}
            </Group>
          </View>
        ) : null}
        <T v="foot" style={{ paddingHorizontal: 4 }}>Someone sees one of these answers only when they gave the same one.</T>
        {save.error ? <T v="foot" color={brand.red}>{ApiError.message(save.error)}</T> : null}
      </ScrollView>
      <Bottom>
        <Button kind="warm" title={editing ? 'Save' : 'Continue'} disabled={!enough} loading={save.isPending} onPress={() => save.mutate()} />
      </Bottom>
    </View>
  );
}

const styles = StyleSheet.create({
  question: { fontFamily: font.display, fontSize: 30, lineHeight: 35, letterSpacing: -0.5 },
  line: { flexDirection: 'row', alignItems: 'center' },
  sep: { position: 'absolute', top: 0, right: 0, left: 16, height: StyleSheet.hairlineWidth },
  star: { width: 56, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
});
