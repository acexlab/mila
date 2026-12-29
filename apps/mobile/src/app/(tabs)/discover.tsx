import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { ApiError, backend, type Card } from '../../api';
import { Icon } from '../../components/Icon';
import { Button, Gradient, Loading, Pill, PressScale, T, Wordmark } from '../../components/ui';
import { ProfileCard } from '../../features/discover/ProfileCard';
import { ProfileSheet } from '../../features/discover/ProfileSheet';
import { filterCount } from '../../features/plans/plans';
import { ReportSheet } from '../../features/safety/ReportSheet';
import { newId } from '../../lib/id';
import { qk, useMe } from '../../state/queries';
import { brand, ease, font, useTheme } from '../../theme';

type Action = 'like' | 'pass';

export default function Discover() {
  const { c, reduceMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const qc = useQueryClient();
  const feed = useQuery({ queryKey: qk.candidates, queryFn: () => backend.candidates() });
  const me = useMe();
  const [gone, setGone] = useState<Set<string>>(new Set());
  const [quotaHit, setQuotaHit] = useState(false);
  const [sheet, setSheet] = useState<'profile' | 'report' | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const cards = useMemo(() => (feed.data?.profiles ?? []).filter((p) => !gone.has(p.userId)), [feed.data, gone]);
  const top = cards[0];
  const next = cards[1];
  const limits = feed.data?.limits;
  const left = remaining ?? (limits ? Math.max(0, limits.swipes.limit - limits.swipes.used) : 0);

  const x = useSharedValue(0);
  const y = useSharedValue(0);

  const swipe = useMutation({
    mutationFn: ({ card, action, key }: { card: Card; action: Action; key: string }) => backend.swipe(card.userId, action, key),
    onSuccess: (r, v) => {
      if (r.matched && r.matchId) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        void qc.invalidateQueries({ queryKey: qk.matches });
        router.push({ pathname: '/match/[id]', params: { id: r.matchId, name: v.card.firstName, source: 'swipe' } });
      }
      setRemaining(r.remaining);
      if (r.remaining <= 0) setQuotaHit(true);
    },
    onError: (e, v) => {
      // Server said no: put the card back.
      setGone((g) => { const n = new Set(g); n.delete(v.card.userId); return n; });
      if (e instanceof ApiError && e.code === 'QUOTA_EXCEEDED') setQuotaHit(true);
      else setToast(ApiError.message(e));
    },
  });

  const commit = useCallback((action: Action) => {
    if (!top) return;
    setGone((g) => new Set(g).add(top.userId));
    x.set(0);
    y.set(0);
    swipe.mutate({ card: top, action, key: newId() });
    if (cards.length <= 3) void qc.invalidateQueries({ queryKey: qk.candidates });
  }, [top, swipe, x, y, cards.length, qc]);

  const fly = useCallback((action: Action) => {
    void Haptics.impactAsync(action === 'like' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light);
    const to = (action === 'like' ? 1 : -1) * width * 1.4;
    if (reduceMotion) return commit(action);
    x.set(withTiming(to, { duration: 260, easing: ease.out }, () => scheduleOnRN(commit, action)));
  }, [width, x, reduceMotion, commit]);

  const undo = useMutation({
    mutationFn: () => backend.undo(),
    onSuccess: async (r) => {
      setGone((g) => { const n = new Set(g); n.delete(r.undoneTargetId); return n; });
      setQuotaHit(false);
      setRemaining(null);
      await qc.invalidateQueries({ queryKey: qk.candidates });
    },
    onError: (e) => setToast(ApiError.message(e)),
  });

  const pan = usePanGesture({
    activeOffsetX: [-8, 8],
    onUpdate: (e) => {
      'worklet';
      x.set(e.translationX);
      y.set(e.translationY * 0.25);
    },
    onDeactivate: (e) => {
      'worklet';
      const dir = Math.abs(x.value) > 110 || Math.abs(e.velocityX) > 800 ? Math.sign(x.value || e.velocityX) : 0;
      if (dir !== 0) {
        x.set(withTiming(dir * width * 1.4, { duration: 240, easing: ease.out }, () => scheduleOnRN(commit, dir > 0 ? 'like' : 'pass')));
      } else {
        x.set(withSpring(0, { damping: 18, stiffness: 220 }));
        y.set(withSpring(0, { damping: 18, stiffness: 220 }));
      }
    },
  });

  const topStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { rotate: `${interpolate(x.value, [-width, width], [-14, 14])}deg` }],
  }));
  const underStyle = useAnimatedStyle(() => {
    const p = Math.min(1, Math.abs(x.value) / 160);
    return { transform: [{ scale: 0.94 + 0.06 * p }, { translateY: 14 - 14 * p }], opacity: 0.7 + 0.3 * p };
  });

  const head = (
    <View style={[styles.head, { paddingTop: insets.top + 6 }]}>
      <Wordmark size={30} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <Pill style={{ alignSelf: 'center' }}><T v="foot" color={c.label}><T v="foot" color={brand.tint} style={{ fontFamily: font.bold }}>{left}</T>/{limits?.swipes.limit ?? 20} today</T></Pill>
        <Pressable onPress={() => router.push('/filters')} hitSlop={8} accessibilityLabel="Filters" style={styles.navbtn}>
          <Icon name="sliders" size={24} color={c.label} />
        </Pressable>
      </View>
    </View>
  );

  if (feed.isLoading) return <View style={{ flex: 1, backgroundColor: c.bg }}>{head}<Loading /></View>;
  if (feed.error) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        {head}
        <Empty title="Can't load people" sub={ApiError.message(feed.error)} cta="Try Again" onCta={() => void feed.refetch()} />
      </View>
    );
  }
  if (!top && left > 0 && !quotaHit && me.data && filterCount(me.data)) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        {head}
        <Empty title="Nobody new fits your filters" sub="Take one off to see more people." cta="Change Filters" onCta={() => router.push('/filters')} />
      </View>
    );
  }
  if (quotaHit || left <= 0 || !top) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        {head}
        <Empty title={quotaHit || left <= 0 ? `That's today's ${limits?.swipes.limit ?? 20}` : "You're all caught up"}
          sub="New people at midnight. In the meantime, try an audio match." cta="Go Live" onCta={() => router.navigate('/(tabs)/live')} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {head}
      <View style={styles.deck}>
        {next ? (
          <Animated.View key={next.userId} style={[StyleSheet.absoluteFill, underStyle]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <ProfileCard card={next} />
          </Animated.View>
        ) : null}
        <GestureDetector gesture={pan}>
          <Animated.View key={top.userId} style={[StyleSheet.absoluteFill, topStyle]} accessibilityLabel={`${top.firstName}, ${top.age}`}
            accessibilityActions={[{ name: 'like', label: 'Like' }, { name: 'pass', label: 'Pass' }]}
            onAccessibilityAction={(e) => fly(e.nativeEvent.actionName === 'like' ? 'like' : 'pass')}>
            <ProfileCard card={top} x={x} top onInfo={() => setSheet('profile')} />
          </Animated.View>
        </GestureDetector>
      </View>
      <View style={styles.actions}>
        <Round size={46} label="Undo" onPress={() => undo.mutate()} disabled={undo.isPending}><Icon name="undo" size={22} color={brand.warm1} /></Round>
        <Round size={62} label="Pass" onPress={() => fly('pass')}><Icon name="x" size={30} color={brand.red} /></Round>
        <Round size={72} label="Like" onPress={() => fly('like')} warm><Icon name="heart" size={30} color="#fff" /></Round>
        <Round size={46} label="Audio match" onPress={() => router.navigate('/(tabs)/live')}><Icon name="mic" size={22} color={brand.leaf} /></Round>
      </View>
      {toast ? (
        <Pressable onPress={() => setToast(null)} style={[styles.toast, { backgroundColor: c.label }]}>
          <T v="foot" color={c.bg}>{toast}</T>
        </Pressable>
      ) : null}
      <ProfileSheet card={top} open={sheet === 'profile'} onClose={() => setSheet(null)}
        onLike={() => { setSheet(null); fly('like'); }} onPass={() => { setSheet(null); fly('pass'); }} onReport={() => setSheet('report')} />
      <ReportSheet open={sheet === 'report'} onClose={() => setSheet(null)} userId={top.userId} context="discover" name={top.firstName}
        onDone={() => setGone((g) => new Set(g).add(top.userId))} />
    </View>
  );
}

function Round({ size, label, onPress, children, warm, disabled }: { size: number; label: string; onPress: () => void; children: React.ReactNode; warm?: boolean; disabled?: boolean }) {
  const { c } = useTheme();
  return (
    <PressScale scale={0.9} onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label}
      style={[styles.round, { width: size, height: size, borderRadius: size / 2, backgroundColor: warm ? brand.tint : c.elev }, warm && styles.roundWarm]}>
      {warm ? <Gradient colors={brand.grad} style={[StyleSheet.absoluteFill, { borderRadius: size / 2 }]} /> : null}
      <View>{children}</View>
    </PressScale>
  );
}

function Empty({ title, sub, cta, onCta }: { title: string; sub: string; cta: string; onCta: () => void }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 32 }}>
      <T v="title2" style={{ textAlign: 'center' }}>{title}</T>
      <T v="sub" style={{ textAlign: 'center', maxWidth: 280 }}>{sub}</T>
      <Button kind="warm" title={cta} onPress={onCta} style={{ alignSelf: 'center', paddingHorizontal: 12 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingBottom: 6 },
  navbtn: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  deck: { flex: 1, marginHorizontal: 12, marginTop: 4 },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 20, paddingVertical: 12 },
  round: { alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 4 },
  roundWarm: { shadowColor: brand.warm2, shadowOpacity: 0.6, shadowRadius: 14, shadowOffset: { width: 0, height: 10 } },
  toast: { position: 'absolute', alignSelf: 'center', bottom: 110, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 10 },
});
