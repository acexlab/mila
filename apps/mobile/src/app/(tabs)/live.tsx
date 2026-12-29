import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError, backend, type Mode } from '../../api';
import { Icon } from '../../components/Icon';
import { Cell, Glow, Group, IconTile, LiveDot, Pill, PressScale, T } from '../../components/ui';
import { filterCount } from '../../features/plans/plans';
import { micStatus } from '../../features/live/audio/mic';
import { useMe } from '../../state/queries';
import { brand, font, radius, useTheme } from '../../theme';

function WaveBar({ i }: { i: number }) {
  const { reduceMotion } = useTheme();
  const h = useSharedValue(0.3);
  useEffect(() => {
    if (!reduceMotion) h.set(withDelay(i * 120, withRepeat(withTiming(1, { duration: 520 + i * 60 }), -1, true)));
  }, [h, i, reduceMotion]);
  const s = useAnimatedStyle(() => ({ transform: [{ scaleY: 0.3 + 0.7 * h.value }] }));
  return <Animated.View style={[styles.wbar, s]} />;
}

export default function Live() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const me = useMe();
  const [err, setErr] = useState<string | null>(null);
  const join = useMutation({
    mutationFn: (mode: Mode) => backend.liveJoin(mode),
    onSuccess: (_r, mode) => router.push({ pathname: '/live/queue', params: { mode } }),
    onError: (e) => setErr(ApiError.message(e)),
  });
  /** Microphone first: the explanation screen asks for it, and only then joins the queue. */
  const joinAudio = async () => {
    setErr(null);
    const mic = await micStatus();
    if (mic === 'granted') join.mutate('audio');
    else router.push({ pathname: '/live/mic', params: mic === 'blocked' ? { blocked: '1' } : {} });
  };
  const l = me.data?.limits;
  const p = me.data?.preferences;
  const show = !p ? '' : p.showGenders.length > 1 ? 'Everyone' : p.showGenders[0] === 'man' ? 'Men' : 'Women';
  const more = me.data ? filterCount(me.data) : 0;
  const paused = p?.paused;

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 24, gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <T v="large" accessibilityRole="header">Live</T>
        <Pill><LiveDot /><T v="foot" color={c.label}>Verified adults only</T></Pill>
      </View>
      <Pressable onPress={() => router.push('/filters')} style={[styles.prefline, { backgroundColor: c.elev }]} accessibilityRole="button">
        <View style={[styles.ico, { backgroundColor: c.fill }]}><Icon name="sliders" size={18} color={c.label} /></View>
        <View style={{ flex: 1 }}>
          <T v="headline" style={{ fontSize: 15 }}>Matching you with</T>
          <T v="foot">{show} · {p?.ageMin}–{p?.ageMax}{more ? ` · ${more} more ${more === 1 ? 'filter' : 'filters'}` : ''}</T>
        </View>
        <T color={c.label3} style={{ fontSize: 22 }}>›</T>
      </Pressable>
      {paused ? <T v="foot" color={brand.red}>Your profile is paused. Unpause it in You to use Live.</T> : null}

      <PressScale disabled={join.isPending || paused} onPress={() => void joinAudio()} style={styles.tile} accessibilityRole="button" accessibilityLabel="Join audio match">
        <Glow colors={brand.audioTile} stops={[0, 45, 100]} at={[100, 0]} size={[120, 120]} />
        <View style={styles.wave} pointerEvents="none">{Array.from({ length: 6 }, (_, i) => <WaveBar key={i} i={i} />)}</View>
        <View style={styles.meta}>
          <View style={styles.tag}><Icon name="mic" size={14} color="#fff" /><T v="foot" color="#fff" style={styles.tagText}>Audio</T></View>
          {l ? <View style={styles.tag}><T v="foot" color="#fff" style={styles.tagText}>{Math.max(0, l.audio.limit - l.audio.used)} of {l.audio.limit} left</T></View> : null}
        </View>
        <View style={{ gap: 6 }}>
          <T color="#fff" style={styles.tileTitle}>Join audio match</T>
          <T v="sub" color="rgba(255,255,255,0.85)" style={styles.tileSub}>A one-minute voice call with someone the algorithm thinks you'll click with.</T>
        </View>
        <View style={[styles.go, { backgroundColor: '#fff' }]}><T v="headline" color={brand.ink} style={{ fontSize: 16 }}>Join now</T><Icon name="skip" size={16} color={brand.ink} /></View>
      </PressScale>

      <PressScale disabled={join.isPending || paused} onPress={() => { setErr(null); join.mutate('chat'); }} style={styles.tile} accessibilityRole="button" accessibilityLabel="Join random chat">
        <Glow colors={brand.chatTile} stops={[0, 45, 100]} at={[0, 0]} size={[120, 120]} />
        <View style={styles.meta}>
          <View style={styles.tag}><T v="foot" color="#fff" style={styles.tagText}>5 min</T></View>
          {l ? <View style={styles.tag}><T v="foot" color="#fff" style={styles.tagText}>{Math.max(0, l.chats.limit - l.chats.used)} of {l.chats.limit} left</T></View> : null}
        </View>
        <View style={styles.bubbles} pointerEvents="none">
          {['biryani or puttu?', 'biryani obviously'].map((b, i) => (
            <View key={b} style={[styles.bubble, i === 0 && styles.bubbleDark]}>
              <T v="cap" color={i === 0 ? '#fff' : '#2A1503'} style={{ fontFamily: font.semibold }}>{b}</T>
            </View>
          ))}
        </View>
        <View style={{ gap: 6 }}>
          <T color="#fff" style={styles.tileTitle}>Join random chat</T>
          <T v="sub" color="#fff" style={styles.tileSub}>Chat with one compatible stranger. Keep talking only if you both want to.</T>
        </View>
        <View style={[styles.go, { backgroundColor: '#101418' }]}><T v="headline" color="#fff" style={{ fontSize: 16 }}>Start chatting</T><Icon name="skip" size={16} color="#fff" /></View>
      </PressScale>

      {err ? <T v="foot" color={brand.red}>{err}</T> : null}
      {me.data && me.data.plan.current !== 'super_premium' ? (
        <Group><Cell first left={<IconTile name="mic" bg={brand.warm1} />} label="More calls a day" value="See plans" onPress={() => router.push('/plans')} /></Group>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', paddingHorizontal: 4 }}>
        <View style={[styles.ico, { backgroundColor: c.fill }]}><Icon name="shield" size={18} color={c.label2} /></View>
        <T v="foot" style={{ flex: 1 }}>Verified adults only. Photos stay blurred until you both continue. Calls are never recorded.</T>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  prefline: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: radius.group },
  ico: { width: 30, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  tile: { minHeight: 222, borderRadius: radius.tile, overflow: 'hidden', padding: 20, gap: 14, justifyContent: 'space-between' },
  meta: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  tag: { flexDirection: 'row', gap: 5, alignItems: 'center', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: 'rgba(255,255,255,0.18)' },
  tagText: { fontFamily: font.semibold, fontVariant: ['tabular-nums'] },
  tileSub: { maxWidth: 280 },
  tileTitle: { fontFamily: font.displayHeavy, fontSize: 30, letterSpacing: -0.6, lineHeight: 32 },
  go: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 18, paddingVertical: 11 },
  wave: { position: 'absolute', right: 20, top: 20, flexDirection: 'row', gap: 4, alignItems: 'center', height: 56 },
  wbar: { width: 5, height: 56, borderRadius: 3, backgroundColor: brand.warm1 },
  bubbles: { position: 'absolute', right: 16, bottom: 16, gap: 5, alignItems: 'flex-end' },
  bubble: { borderRadius: 14, borderBottomRightRadius: 4, paddingHorizontal: 11, paddingVertical: 6, backgroundColor: 'rgba(255,255,255,0.95)' },
  bubbleDark: { alignSelf: 'flex-start', marginRight: 18, borderBottomRightRadius: 14, borderBottomLeftRadius: 4, backgroundColor: 'rgba(16,20,24,0.85)' },
});
