import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import type { Card } from '../../api';
import { Icon } from '../../components/Icon';
import { Gradient, T } from '../../components/ui';
import { CommonGround } from '../questions/CommonGround';
import { VerifiedBadge } from '../photo-check/VerifiedBadge';
import { intentLabel } from '../../lib/format';
import { src } from '../../lib/img';
import { brand, font, radius } from '../../theme';

/**
 * One Discover card (prototype `.pcard`): photo slides then a prompt slide, tap left/right to
 * page, LIKE/NOPE stamps driven by the drag position. Shows city only, never distance or DOB.
 */
export function ProfileCard({ card, x, top, onInfo }: { card: Card; x?: SharedValue<number>; top?: boolean; onInfo?: () => void }) {
  const slides = [...card.photos.map((p) => ({ kind: 'photo' as const, p })), ...(card.prompts[0] ? [{ kind: 'prompt' as const }] : [])];
  const [i, setI] = useState(0);
  const like = useAnimatedStyle(() => ({ opacity: x ? Math.min(1, Math.max(0, x.value / 90)) : 0 }));
  const nope = useAnimatedStyle(() => ({ opacity: x ? Math.min(1, Math.max(0, -x.value / 90)) : 0 }));
  const s = slides[i] ?? slides[0];
  const prompt = card.prompts[0];
  const shared = new Set(card.sharedInterestIds);
  // What you share comes first and stands out.
  const tags = [...card.interests].sort((a, b) => Number(shared.has(b.id)) - Number(shared.has(a.id))).slice(0, card.commonGround.length ? 2 : 3);
  return (
    <View style={styles.card}>
      {s?.kind === 'photo' ? (
        <Image source={src(s.p.url)} style={StyleSheet.absoluteFill} contentFit="cover" transition={160} accessibilityIgnoresInvertColors />
      ) : (
        <>
          <Image source={src(card.photos[0]?.url)} style={[StyleSheet.absoluteFill, { opacity: 0.35 }]} blurRadius={30} contentFit="cover" />
          <Gradient colors={brand.promptGrad} style={StyleSheet.absoluteFill} />
          <View style={styles.prompt}>
            <T v="cap" color={brand.warm1} style={{ fontFamily: font.bold, letterSpacing: 1, textTransform: 'uppercase' }}>{prompt?.question}</T>
            <T color="#fff" style={{ fontFamily: font.display, fontSize: 28, lineHeight: 32 }}>{prompt?.answer}</T>
          </View>
        </>
      )}
      <Gradient radial colors={['rgba(0,0,0,0.28)', 'rgba(0,0,0,0)']} style={[StyleSheet.absoluteFill, { bottom: '82%' }]} />
      <Gradient radial colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.18)', 'rgba(0,0,0,0.78)']} style={[StyleSheet.absoluteFill, { top: '45%' }]} />
      {slides.length > 1 ? (
        <View style={styles.bars}>
          {slides.map((_, k) => <View key={k} style={[styles.bar, { backgroundColor: k === i ? '#fff' : 'rgba(255,255,255,0.38)' }]} />)}
        </View>
      ) : null}
      <Animated.View style={[styles.stamp, styles.stampLike, like]} pointerEvents="none"><T style={[styles.stampText, { color: brand.stampLike }]}>LIKE</T></Animated.View>
      <Animated.View style={[styles.stamp, styles.stampNope, nope]} pointerEvents="none"><T style={[styles.stampText, { color: brand.stampPass }]}>NOPE</T></Animated.View>
      {top ? (
        <View style={[StyleSheet.absoluteFill, { flexDirection: 'row', bottom: 120 }]}>
          <Pressable style={{ flex: 1 }} onPress={() => setI((n) => Math.max(0, n - 1))} accessibilityLabel="Previous photo" />
          <Pressable style={{ flex: 1 }} onPress={() => setI((n) => Math.min(slides.length - 1, n + 1))} accessibilityLabel="Next photo" />
        </View>
      ) : null}
      <View style={styles.info} pointerEvents="box-none">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <T color="#fff" style={{ fontFamily: font.displayHeavy, fontSize: 34, lineHeight: 40, letterSpacing: -0.6 }}>{card.firstName}</T>
          <T color="#fff" style={{ fontFamily: font.display, fontSize: 30, lineHeight: 40, opacity: 0.9 }}>{card.age}</T>
          {card.verified ? <VerifiedBadge size={22} /> : null}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name="pin" size={14} color="rgba(255,255,255,0.85)" />
          <T v="sub" color="rgba(255,255,255,0.85)">{card.city} · {intentLabel(card.intent)}</T>
        </View>
        {card.commonGround.length ? <View style={{ marginTop: 6, marginRight: 52 }}><CommonGround lines={card.commonGround} color="#fff" limit={1} /></View> : null}
        {tags.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6, marginRight: 52 }}>
            {tags.map((t) => (
              <View key={t.id} style={[styles.tag, shared.has(t.id) && styles.tagShared]}><T v="foot" color={shared.has(t.id) ? '#2A1503' : '#fff'} style={{ fontFamily: font.semibold }}>{t.label}</T></View>
            ))}
          </View>
        ) : null}
        {top && onInfo ? (
          <Pressable onPress={onInfo} style={styles.infoBtn} accessibilityRole="button" accessibilityLabel="Open full profile" hitSlop={8}>
            <Icon name="info" size={22} color="#fff" />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, borderRadius: radius.card, overflow: 'hidden', backgroundColor: '#163A33' },
  bars: { position: 'absolute', top: 10, left: 12, right: 12, flexDirection: 'row', gap: 4 },
  bar: { flex: 1, height: 3, borderRadius: 2 },
  prompt: { flex: 1, justifyContent: 'center', padding: 28, gap: 10 },
  info: { position: 'absolute', left: 18, right: 18, bottom: 18, gap: 4 },
  infoBtn: { position: 'absolute', right: 0, bottom: 4, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  tag: { backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  tagShared: { backgroundColor: 'rgba(246,169,59,0.94)' },
  stamp: { position: 'absolute', top: 44, borderWidth: 3, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 2 },
  stampLike: { left: 22, borderColor: brand.stampLike, transform: [{ rotate: '-14deg' }] },
  stampNope: { right: 22, borderColor: brand.stampPass, transform: [{ rotate: '14deg' }] },
  stampText: { fontFamily: font.displayHeavy, fontSize: 34, letterSpacing: 2 },
});
