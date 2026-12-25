import { useMutation } from '@tanstack/react-query';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';
import { backend, MOCK } from '../../../api';
import { Icon, type IconName } from '../../../components/Icon';
import { Glow, Loading, PressScale, T } from '../../../components/ui';
import { CommonGround } from '../../../features/questions/CommonGround';
import { Ended } from '../../../features/live/Ended';
import { PartnerLevel } from '../../../features/live/audio/PartnerLevel';
import { useAudioCall } from '../../../features/live/audio/useAudioCall';
import { useLiveSession, useNow } from '../../../features/live/useLive';
import { ReportSheet } from '../../../features/safety/ReportSheet';
import { clock } from '../../../lib/format';
import { src } from '../../../lib/img';
import { brand, font, useTheme } from '../../../theme';

const ICE = ["What's a song you've had on repeat this week?", 'Best thattukada you know, and why?', 'Mountains in Munnar or beach in Varkala?', 'What did you want to be at age ten?', "What's the most Kerala thing about you?"];
const C = 2 * Math.PI * 47;

/** Real call: bar heights follow the partner's audio level. */
function LevelBar({ i, level }: { i: number; level: SharedValue<number> }) {
  const shape = 0.45 + ((i * 37) % 60) / 110;
  const s = useAnimatedStyle(() => ({ transform: [{ scaleY: 0.12 + level.value * shape }] }));
  return <Animated.View style={[styles.bar, s]} />;
}

/** Demo mode (no audio server): a gentle simulated waveform. */
function Bar({ i, on }: { i: number; on: boolean }) {
  const { reduceMotion } = useTheme();
  const h = useSharedValue(0.2);
  useEffect(() => {
    h.set(on && !reduceMotion ? withDelay((i % 7) * 70, withRepeat(withTiming(0.4 + ((i * 37) % 60) / 100, { duration: 380 + (i % 5) * 90 }), -1, true)) : withTiming(0.15));
  }, [h, i, on, reduceMotion]);
  const s = useAnimatedStyle(() => ({ transform: [{ scaleY: h.value }] }));
  return <Animated.View style={[styles.bar, s]} />;
}

function Ctl({ icon, label, on, red, onPress }: { icon: IconName; label: string; on?: boolean; red?: boolean; onPress: () => void }) {
  return (
    <PressScale onPress={onPress} scale={0.92} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!on }} style={{ alignItems: 'center', gap: 6 }}>
      <View style={[styles.ctl, { backgroundColor: red ? brand.red : on ? '#fff' : 'rgba(255,255,255,0.14)' }]}>
        <Icon name={icon} size={26} color={on && !red ? brand.ink : '#fff'} />
      </View>
      <T v="cap" color="rgba(255,255,255,0.8)">{label}</T>
    </PressScale>
  );
}

/**
 * One-minute audio match. The server owns the timer (endsAt) and the session state.
 * Audio goes over LiveKit (useAudioCall): audio-only and never recorded.
 */
export default function Call() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useLiveSession(id, 1000);
  const now = useNow();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  // Small phones, or Safari with its toolbars showing: a smaller photo keeps every control on screen.
  const tight = height < 740;
  const ring = height < 620 ? 104 : tight ? 148 : 190;
  useEffect(() => {
    // A locked screen would end the call. Not every browser supports this, so a refusal is fine.
    void activateKeepAwakeAsync('call').catch(() => undefined);
    return () => void deactivateKeepAwake('call').catch(() => undefined);
  }, []);
  const [muted, setMuted] = useState(false);
  const [speaker, setSpeaker] = useState(true);
  const [ice, setIce] = useState(0);
  const [report, setReport] = useState(false);
  const leave = useMutation({ mutationFn: () => backend.liveLeave(id), onSuccess: () => void s.refetch() });
  const d = s.data;
  const level = useSharedValue(0);
  const onMicDenied = useCallback(() => {
    void backend.liveLeave(id).catch(() => undefined);
    router.replace({ pathname: '/live/mic', params: { blocked: '1' } });
  }, [id]);
  const onBackgrounded = useCallback(() => leave.mutate(), [leave]);
  const audio = useAudioCall({ id, open: d?.state === 'connecting' || d?.state === 'active', muted, speaker, onMicDenied, onBackgrounded });
  const hangUp = () => {
    audio.hangUp();
    leave.mutate();
  };

  useEffect(() => {
    if (d && (d.state === 'ended' || d.state === 'decided') && d.decisionDeadline) router.replace({ pathname: '/live/decide/[id]', params: { id } });
  }, [d, id]);

  if (!d) return <Loading />;
  if ((d.state === 'ended' || d.state === 'failed') && !d.decisionDeadline) {
    if (d.state === 'failed') return <Ended title="The call didn't connect" />;
    return leave.isSuccess
      ? <Ended title="You left the call" sub="After the full minute, you can both choose to keep in touch." />
      : <Ended title="They left the call" sub="It happens. Plenty more people to meet." />;
  }
  // Questions made from what these two have in common come first.
  const starters = [...d.partner.icebreakers.map((x) => `${x.line}. ${x.ask}`), ...ICE];
  const active = d.state === 'active';
  const total = 60_000;
  const left = d.endsAt ? Math.min(total, Math.max(0, Date.parse(d.endsAt) - now)) : total;
  const p = d.partner;
  return (
    <View style={{ flex: 1 }}>
      <Glow colors={brand.liveGrad} />
      <View style={{ flex: 1, paddingTop: insets.top + 14, paddingHorizontal: 20, gap: tight ? 8 : 14 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <View style={styles.pill}><View style={[styles.dot, { backgroundColor: active ? brand.leaf : brand.warm1 }]} /><T v="foot" color="#fff">{audio.status === 'failed' ? 'Audio problem' : active ? (MOCK ? 'Demo call, no sound' : 'Live audio') : 'Connecting…'}</T></View>
          <View style={styles.pill}><Icon name="lock" size={13} color="#fff" /><T v="foot" color="#fff">Not recorded</T></View>
        </View>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: tight ? 8 : 14, paddingBottom: 10 }} showsVerticalScrollIndicator={false}>
          <View style={[styles.av, { width: ring, height: ring }]}>
            <View style={[styles.avInner, { width: ring * 0.885, height: ring * 0.885 }]}>
              {p.blurredPhotoUrl ? <Image source={src(p.blurredPhotoUrl)} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={typeof p.blurredPhotoUrl !== 'string' ? 40 : 0} /> : null}
            </View>
            <Svg viewBox="0 0 100 100" style={StyleSheet.absoluteFill}>
              <Defs><LinearGradient id="g1"><Stop offset="0" stopColor={brand.warm1} /><Stop offset="1" stopColor={brand.warm2} /></LinearGradient></Defs>
              <Circle cx="50" cy="50" r="47" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="2.5" />
              <Circle cx="50" cy="50" r="47" fill="none" stroke="url(#g1)" strokeWidth="2.5" strokeLinecap="round" strokeDasharray={C}
                strokeDashoffset={C * (1 - left / total)} transform="rotate(-90 50 50)" />
            </Svg>
          </View>
          <View style={{ alignItems: 'center' }}>
            <T color="#fff" style={{ fontFamily: font.display, fontSize: 30, lineHeight: 38 }}>{p.firstName}, {p.age}</T>
            <T v="sub" color="rgba(255,255,255,0.7)">{p.city}{p.sharedInterests.length ? ` · Both into ${p.sharedInterests.slice(0, 2).join(', ')}` : ''}</T>
            {p.commonGround.length ? <View style={{ marginTop: 6 }}><CommonGround lines={p.commonGround} color="#fff" limit={1} /></View> : null}
          </View>
          <T color="#fff" style={styles.timer} accessibilityLabel={`${Math.ceil(left / 1000)} seconds left`}>{clock(left)}</T>
          <View style={styles.wave} accessibilityElementsHidden>{Array.from({ length: 28 }, (_, i) => (audio.available ? <LevelBar key={i} i={i} level={level} /> : <Bar key={i} i={i} on={active && !muted} />))}</View>
          {audio.lk && audio.partnerTrack ? <PartnerLevel lk={audio.lk} track={audio.partnerTrack} level={level} /> : null}
          {audio.needsTap ? (
            <PressScale onPress={audio.playSound} accessibilityRole="button" style={styles.hear}><Icon name="spk" size={18} color={brand.ink} /><T v="headline" color={brand.ink}>Tap to hear {p.firstName}</T></PressScale>
          ) : null}
          {audio.status === 'failed' ? <T v="foot" color={brand.warm1} style={{ textAlign: 'center' }}>We couldn't connect the audio. Check your internet; no call is used if it never connects.</T> : null}
          <View style={styles.ice}>
            <T v="cap" color={brand.warm1} style={{ fontFamily: font.bold, textTransform: 'uppercase', letterSpacing: 1 }}>Icebreaker</T>
            <T color="#fff" style={{ fontFamily: font.display, fontSize: 19, lineHeight: 24 }}>{starters[ice % starters.length]}</T>
            <PressScale onPress={() => setIce((i) => i + 1)} accessibilityRole="button"><T v="sub" color={brand.warm1}>Next question ›</T></PressScale>
          </View>
        </ScrollView>
        <View style={[styles.ctls, { marginBottom: Math.max(insets.bottom, 10) + (tight ? 4 : 14) }]}>
          <Ctl icon={muted ? 'micoff' : 'mic'} label={muted ? 'Unmute' : 'Mute'} on={muted} onPress={() => setMuted((m) => !m)} />
          {/* A browser can't choose between speaker and earpiece. */}
          {Platform.OS === 'web' ? null : <Ctl icon="spk" label="Speaker" on={speaker} onPress={() => setSpeaker((x) => !x)} />}
          <Ctl icon="flag" label="Report" onPress={() => setReport(true)} />
          <Ctl icon="end" label="Leave" red onPress={hangUp} />
        </View>
      </View>
      <ReportSheet open={report} onClose={() => setReport(false)} context="audio" contextId={id} name={p.firstName} onDone={() => { audio.hangUp(); router.dismissTo('/(tabs)/live'); }} />
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { flexDirection: 'row', gap: 6, alignItems: 'center', borderRadius: 999, paddingHorizontal: 11, paddingVertical: 6, backgroundColor: 'rgba(255,255,255,0.12)' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  av: { alignSelf: 'center', alignItems: 'center', justifyContent: 'center' },
  avInner: { borderRadius: 95, overflow: 'hidden', backgroundColor: '#163A33' },
  timer: { fontFamily: font.displayHeavy, fontSize: 44, lineHeight: 50, textAlign: 'center', fontVariant: ['tabular-nums'] },
  wave: { flexDirection: 'row', height: 40, alignItems: 'center', justifyContent: 'center', gap: 4 },
  bar: { width: 4, height: 40, borderRadius: 2, backgroundColor: brand.stampLike },
  hear: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', alignSelf: 'center', borderRadius: 999, paddingHorizontal: 18, minHeight: 44, backgroundColor: '#fff' },
  ice: { borderRadius: 18, padding: 16, gap: 6, backgroundColor: 'rgba(255,255,255,0.08)' },
  ctls: { flexDirection: 'row', justifyContent: 'space-around' },
  ctl: { width: 62, height: 62, borderRadius: 31, alignItems: 'center', justifyContent: 'center' },
});
