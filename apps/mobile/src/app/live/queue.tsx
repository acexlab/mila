import { MATCH_QUESTIONS } from '@mila/shared';
import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';
import { backend, type Mode } from '../../api';
import { MyPhoto } from '../../components/MyPhoto';
import { Bottom, Button, Glow, T } from '../../components/ui';
import { useHeartbeat, useLiveCurrent } from '../../features/live/useLive';
import { qk, useCatalog, useMatchAnswers, useMe } from '../../state/queries';
import { brand, ease, font, useTheme } from '../../theme';

function Ring({ i }: { i: number }) {
  const { reduceMotion } = useTheme();
  const t = useSharedValue(0);
  useEffect(() => {
    if (!reduceMotion) t.set(withDelay(i * 900, withRepeat(withTiming(1, { duration: 2700, easing: ease.out }), -1, false)));
  }, [t, i, reduceMotion]);
  const s = useAnimatedStyle(() => ({ opacity: 0.8 * (1 - t.value), transform: [{ scale: 0.3 + t.value }] }));
  return <Animated.View style={[styles.ring, s]} />;
}

const STEPS = (city: string, topics: string) => [
  `Looking for people near ${city}…`, topics ? `Comparing your answers on ${topics}…` : 'Checking who shares your interests…', 'Almost there…',
];

export default function Queue() {
  const { mode } = useLocalSearchParams<{ mode: Mode }>();
  const qc = useQueryClient();
  const me = useMe();
  const cat = useCatalog();
  const mine = useMatchAnswers().data;
  // What the person marked as most important, or else what they answered first.
  const ids = mine ? (mine.priorities.length ? mine.priorities : Object.keys(mine.answers).slice(0, 2)) : [];
  const topics = MATCH_QUESTIONS.filter((q) => ids.includes(q.id)).map((q) => (q.id === 'sunday' ? q.topic : q.topic.toLowerCase())).join(' and ');
  const cur = useLiveCurrent(true);
  const [step, setStep] = useState(0);
  const [leaving, setLeaving] = useState(false);
  useHeartbeat(cur.data?.state === 'queued');
  const city = cat.data?.cities.find((x) => x.id === me.data?.profile.cityId)?.name ?? 'you';

  useEffect(() => {
    const t = setInterval(() => setStep((s) => Math.min(2, s + 1)), 4000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const d = cur.data;
    if (!d || leaving) return;
    if (d.state === 'session') {
      const id = d.session.sessionId;
      void qc.invalidateQueries({ queryKey: qk.me });
      router.replace(d.session.mode === 'audio' ? { pathname: '/live/call/[id]', params: { id } } : { pathname: '/live/rchat/[id]', params: { id } });
    }
  }, [cur.data, leaving, qc]);

  const cancel = async () => {
    setLeaving(true);
    await backend.liveLeaveQueue(mode).catch(() => undefined);
    router.back();
  };
  const retry = async () => {
    await backend.liveJoin(mode).catch(() => undefined);
    setStep(0);
    void cur.refetch();
  };
  const timedOut = cur.data?.state === 'timeout' || cur.data?.state === 'idle';

  return (
    <View style={{ flex: 1 }}>
      <Glow colors={brand.liveGrad} />
      <View style={{ flex: 1, justifyContent: 'space-between', paddingTop: 90 }}>
        <View style={{ alignItems: 'center' }}>
          <T v="cap" color={brand.warm1} style={{ fontFamily: font.bold, letterSpacing: 1.2, textTransform: 'uppercase' }}>{mode === 'audio' ? 'Audio match' : 'Random chat'}</T>
          <T v="title2" color="#fff" style={{ marginTop: 6 }} accessibilityRole="header">{timedOut ? 'No one free right now' : 'Finding your person'}</T>
        </View>
        <View style={styles.radar} accessibilityElementsHidden>
          {[0, 1, 2].map((i) => <Ring key={i} i={i} />)}
          <View style={styles.me}>
            <MyPhoto size={30} />
          </View>
        </View>
        <T v="sub" color="rgba(255,255,255,0.72)" style={{ textAlign: 'center', minHeight: 60 }} accessibilityLiveRegion="polite">
          {timedOut ? 'Try again in a minute, or browse Discover.' : STEPS(city, topics)[step]}
        </T>
      </View>
      <Bottom>
        {timedOut ? <Button kind="warm" title="Try Again" onPress={() => void retry()} /> : null}
        <Button kind="glass" title={timedOut ? 'Back' : 'Cancel'} loading={leaving} onPress={() => void cancel()} />
      </Bottom>
    </View>
  );
}

const styles = StyleSheet.create({
  radar: { height: 300, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', width: 280, height: 280, borderRadius: 140, borderWidth: 1.5, borderColor: brand.warm1 },
  me: { width: 92, height: 92, borderRadius: 46, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: 'rgba(255,255,255,0.9)' },
});
