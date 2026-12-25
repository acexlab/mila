import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming, ZoomIn } from 'react-native-reanimated';
import { backend } from '../../api';
import { Icon } from '../../components/Icon';
import { Bottom, Button, Glow, Gradient, T } from '../../components/ui';
import { src } from '../../lib/img';
import { qk, useMe } from '../../state/queries';
import { brand, ease, font, useTheme } from '../../theme';

const SPARKS: [number, number, string][] = [[-120, -90, brand.warm1], [110, -110, brand.warm2], [-140, 40, brand.stampLike], [130, 60, '#fff'], [-40, -140, brand.warm2], [60, -150, brand.warm1], [0, 130, brand.stampLike], [-90, 120, '#fff']];

function Spark({ x, y, color, i }: { x: number; y: number; color: string; i: number }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.set(withDelay(200 + i * 30, withTiming(1, { duration: 900, easing: ease.out })));
  }, [t, i]);
  const s = useAnimatedStyle(() => ({ opacity: 1 - t.value, transform: [{ translateX: x * t.value }, { translateY: y * t.value }, { scale: 1 - 0.5 * t.value }] }));
  return <Animated.View style={[styles.spark, { backgroundColor: color }, s]} />;
}

export default function MatchScreen() {
  const { reduceMotion } = useTheme();
  const { id, name, source } = useLocalSearchParams<{ id: string; name?: string; source?: string }>();
  const me = useMe();
  const matches = useQuery({ queryKey: qk.matches, queryFn: () => backend.matches() });
  const m = matches.data?.find((x) => x.matchId === id);
  const partnerName = m?.partner.firstName ?? name ?? '';
  const src_ = source ?? m?.source ?? 'swipe';
  const fromLive = src_ !== 'swipe';
  const a = useSharedValue(reduceMotion ? 0 : -160);
  useEffect(() => {
    a.set(withSpring(0, { damping: 12, stiffness: 140 }));
  }, [a]);
  const left = useAnimatedStyle(() => ({ transform: [{ translateX: a.value - 62 }, { rotate: '-8deg' }] }));
  const right = useAnimatedStyle(() => ({ transform: [{ translateX: 62 - a.value }, { rotate: '8deg' }] }));
  const initial = me.data?.profile.firstName?.[0] ?? 'M';
  return (
    <View style={{ flex: 1, backgroundColor: '#050B0A' }}>
      <Glow colors={brand.liveGrad} />
      <View style={{ flex: 1, justifyContent: 'center', gap: 28, padding: 20 }}>
        <Animated.View entering={reduceMotion ? undefined : FadeIn.duration(400)} style={{ alignItems: 'center' }}>
          <T v="cap" color={brand.warm1} style={{ fontFamily: font.bold, letterSpacing: 1.2, textTransform: 'uppercase' }}>
            {src_ === 'audio' ? 'Audio match' : src_ === 'chat' ? 'Random chat' : 'Swipe'}
          </T>
          <T v="hero" color="#fff" style={{ fontSize: 48, lineHeight: 52, marginTop: 6 }} accessibilityRole="header">It's a match!</T>
          <T v="sub" color="rgba(255,255,255,0.72)" style={{ textAlign: 'center', maxWidth: 280, marginTop: 8 }}>
            You and {partnerName} both said yes. Say something better than "hi".
          </T>
        </Animated.View>
        <View style={{ height: 250, alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View style={[styles.mph, left]}>
            <Gradient colors={brand.grad} style={StyleSheet.absoluteFill} />
            <T color="#fff" style={{ fontFamily: font.displayHeavy, fontSize: 60, lineHeight: 72, marginRight: 34 }}>{initial}</T>
          </Animated.View>
          <Animated.View style={[styles.mph, right]}>
            {m?.partner.photoUrl ? <Image source={src(m.partner.photoUrl)} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
          </Animated.View>
          <Animated.View entering={reduceMotion ? undefined : ZoomIn.delay(250).springify()} style={styles.heart}>
            <Icon name="heart" size={30} color="#fff" />
          </Animated.View>
          {reduceMotion ? null : SPARKS.map(([x, y, col], i) => <Spark key={i} x={x} y={y} color={col} i={i} />)}
        </View>
      </View>
      <Bottom>
        <Button kind="warm" title="Send a Message" onPress={() => router.replace({ pathname: '/chat/[id]', params: { id } })} />
        <Button kind="plain" textColor="#fff" title={fromLive ? 'Keep Exploring' : 'Keep Swiping'} onPress={() => router.dismissTo(fromLive ? '/(tabs)/live' : '/(tabs)/discover')} />
      </Bottom>
    </View>
  );
}

const styles = StyleSheet.create({
  mph: { position: 'absolute', width: 150, height: 200, borderRadius: 24, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: '#fff', backgroundColor: '#163A33' },
  heart: { width: 64, height: 64, borderRadius: 32, backgroundColor: brand.tint, alignItems: 'center', justifyContent: 'center', shadowColor: brand.warm2, shadowOpacity: 0.7, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 8 },
  spark: { position: 'absolute', width: 8, height: 8, borderRadius: 4 },
});
