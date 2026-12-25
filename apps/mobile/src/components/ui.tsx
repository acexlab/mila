import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useId, useState, type ReactNode, type Ref } from 'react';
import {
  ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View,
  type PressableProps, type StyleProp, type TextInputInstance, type TextInputProps, type TextProps, type TextStyle, type ViewStyle,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient as SvgGrad, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { brand, duration, ease, font, radius, type as typeScale, useTheme } from '../theme';
import { Icon } from './Icon';

// ---------------------------------------------------------------- text
type Variant = keyof typeof typeScale;
export function T({ v = 'body', color, style, ...rest }: TextProps & { v?: Variant; color?: string }) {
  const { c } = useTheme();
  const muted = v === 'sub' || v === 'foot' || v === 'cap' || v === 'sect';
  return <Text {...rest} style={[typeScale[v], { color: color ?? (muted ? c.label2 : c.label) }, style]} />;
}

// ---------------------------------------------------------------- press feedback
/** Scale-down on press (transform only), the prototype's :active{transform:scale(.97)}. */
export function PressScale({ children, scale = 0.97, style, outerStyle, haptic, onPress, ...rest }: PressableProps & { scale?: number; style?: StyleProp<ViewStyle>; outerStyle?: StyleProp<ViewStyle>; haptic?: boolean; children?: ReactNode }) {
  const s = useSharedValue(1);
  const { reduceMotion } = useTheme();
  const a = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return (
    <Pressable
      accessibilityRole="button"
      {...rest}
      style={outerStyle}
      onPress={(e) => {
        if (haptic) void Haptics.selectionAsync();
        onPress?.(e);
      }}
      onPressIn={() => s.set(reduceMotion ? 1 : withTiming(scale, { duration: duration.press, easing: ease.out }))}
      onPressOut={() => s.set(withTiming(1, { duration: duration.press, easing: ease.out }))}
    >
      <Animated.View style={[a, style]}>{children}</Animated.View>
    </Pressable>
  );
}

// ---------------------------------------------------------------- buttons
type BtnKind = 'warm' | 'dark' | 'grey' | 'glass' | 'white' | 'plain' | 'red';
export function Button({ title, kind = 'dark', onPress, disabled, loading, icon, style, textColor, compact }: {
  title: string; kind?: BtnKind; onPress?: () => void; disabled?: boolean; loading?: boolean; icon?: ReactNode; style?: StyleProp<ViewStyle>; textColor?: string; compact?: boolean;
}) {
  const { c } = useTheme();
  const bg: Record<BtnKind, string> = { warm: 'transparent', dark: c.label, grey: c.fill, glass: 'rgba(255,255,255,0.14)', white: '#fff', plain: 'transparent', red: brand.red };
  const fg: Record<BtnKind, string> = { warm: '#fff', dark: c.bg, grey: c.label, glass: '#fff', white: '#101418', plain: c.label, red: '#fff' };
  const inner = (
    <View style={[styles.btnInner, compact && { minHeight: 40 }, kind === 'plain' && { minHeight: 44 }]}>
      {loading ? <ActivityIndicator color={fg[kind]} /> : icon}
      <Text style={[styles.btnText, { color: textColor ?? fg[kind] }, kind === 'plain' && { fontFamily: font.medium }, compact && { fontSize: 15 }]}>{title}</Text>
    </View>
  );
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled || loading}
      onPress={onPress}
      outerStyle={style}
      style={[styles.btn, compact && styles.btnCompact, { backgroundColor: bg[kind], opacity: disabled ? 0.35 : 1 }, kind === 'warm' && !disabled && styles.warmShadow]}
    >
      {kind === 'warm' ? <LinearGradient colors={brand.grad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} /> : null}
      {inner}
    </PressScale>
  );
}

export function Chip({ label, on, onPress, warm }: { label: string; on?: boolean; onPress?: () => void; warm?: boolean }) {
  const { c } = useTheme();
  return (
    <PressScale scale={0.96} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!on }}
      style={[styles.chip, { backgroundColor: on ? c.label : c.elev, overflow: 'hidden' }]}>
      {warm && on ? <LinearGradient colors={brand.grad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} /> : null}
      <Text style={{ fontFamily: on ? font.semibold : font.body, fontSize: 15, color: on ? (warm ? '#fff' : c.bg) : c.label }}>{label}</Text>
    </PressScale>
  );
}

export function Segmented<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  const { c, isDark } = useTheme();
  const i = Math.max(0, options.findIndex((o) => o.value === value));
  const x = useSharedValue(i);
  useEffect(() => {
    x.set(withTiming(i, { duration: 280, easing: ease.out }));
  }, [i, x]);
  const thumb = useAnimatedStyle(() => ({ left: `${(x.value * 100) / options.length}%` }));
  return (
    <View style={[styles.seg, { backgroundColor: c.fill }]}>
      <Animated.View style={[styles.segThumb, { width: `${100 / options.length}%`, backgroundColor: isDark ? '#63666C' : c.elev }, thumb]} />
      {options.map((o) => (
        <Pressable key={o.value} style={styles.segBtn} onPress={() => onChange(o.value)} accessibilityRole="button" accessibilityState={{ selected: o.value === value }}>
          <Text style={{ fontFamily: o.value === value ? font.semibold : font.medium, fontSize: 14, color: c.label }}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

// ---------------------------------------------------------------- grouped list
export function Group({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  return <View style={[{ backgroundColor: c.elev, borderRadius: radius.group, overflow: 'hidden' }, style]}>{children}</View>;
}
export function Cell({ label, value, onPress, left, right, first, color, center }: {
  label: string; value?: string; onPress?: () => void; left?: ReactNode; right?: ReactNode; first?: boolean; color?: string; center?: boolean;
}) {
  const { c } = useTheme();
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => [styles.cell, pressed && { backgroundColor: c.fill }]}>
      {!first ? <View style={[styles.sep, { backgroundColor: c.sep, left: left ? 58 : 16 }]} /> : null}
      {left}
      <Text style={[typeScale.body, { flex: 1, color: color ?? c.label, textAlign: center ? 'center' : 'left' }]}>{label}</Text>
      {value ? <Text style={[typeScale.body, { color: c.label2 }]}>{value}</Text> : null}
      {right ?? (onPress && !center ? <Text style={{ color: c.label3, fontSize: 22 }}>›</Text> : null)}
    </Pressable>
  );
}
export function IconTile({ name, bg }: { name: Parameters<typeof Icon>[0]['name']; bg: string }) {
  return (
    <View style={[styles.ico, { backgroundColor: bg }]}>
      <Icon name={name} size={18} color="#fff" />
    </View>
  );
}

export function Switch({ on }: { on: boolean }) {
  const { c } = useTheme();
  const x = useSharedValue(on ? 20 : 0);
  useEffect(() => {
    x.set(withTiming(on ? 20 : 0, { duration: 280, easing: ease.out }));
  }, [on, x]);
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <View style={[styles.switch, { backgroundColor: on ? brand.green : c.fill2 }]} accessibilityRole="switch" accessibilityState={{ checked: on }}>
      <Animated.View style={[styles.knob, knob]} />
    </View>
  );
}

export function Pill({ children, dark: onDark, style }: { children: ReactNode; dark?: boolean; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  return <View style={[styles.pill, { backgroundColor: onDark ? 'rgba(255,255,255,0.12)' : c.elev }, style]}>{children}</View>;
}

export function LiveDot() {
  const s = useSharedValue(0);
  const { reduceMotion } = useTheme();
  useEffect(() => {
    if (!reduceMotion) s.set(withRepeat(withTiming(1, { duration: 1800, easing: ease.out }), -1, false));
  }, [s, reduceMotion]);
  const ring = useAnimatedStyle(() => ({ opacity: 0.6 * (1 - s.value), transform: [{ scale: 1 + s.value * 1.8 }] }));
  return (
    <View style={{ width: 8, height: 8 }}>
      <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: 4, backgroundColor: brand.leaf }, ring]} />
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: brand.leaf }} />
    </View>
  );
}

export function Progress({ step, of = 6 }: { step: number; of?: number }) {
  const { c } = useTheme();
  const w = useSharedValue(0);
  useEffect(() => {
    w.set(withTiming(step / of, { duration: 500, easing: ease.out }));
  }, [step, of, w]);
  const bar = useAnimatedStyle(() => ({ transform: [{ scaleX: w.value }] }));
  return (
    <View style={{ height: 4, borderRadius: 2, backgroundColor: c.fill, overflow: 'hidden' }} accessibilityLabel={`Step ${Math.ceil(step)} of ${of}`}>
      <Animated.View style={[{ height: 4, width: '100%', transformOrigin: 'left' }, bar]}>
        <LinearGradient colors={brand.grad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
      </Animated.View>
    </View>
  );
}

export function Input({ ref, ...props }: TextInputProps & { big?: boolean; ref?: Ref<TextInputInstance> }) {
  const { c } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <TextInput
      ref={ref}
      placeholderTextColor={c.label3}
      {...props}
      onFocus={(e) => { setFocused(true); props.onFocus?.(e); }}
      onBlur={(e) => { setFocused(false); props.onBlur?.(e); }}
      style={[styles.input, { backgroundColor: c.elev, color: c.label, borderColor: focused ? brand.tint : 'transparent' }, props.big && { fontSize: 26, textAlign: 'center', fontFamily: font.semibold }, props.style]}
    />
  );
}

export function Section({ title, children, foot }: { title: string; children: ReactNode; foot?: string }) {
  return (
    <View style={{ gap: 6 }}>
      <T v="sect" style={{ paddingHorizontal: 4 }}>{title}</T>
      {children}
      {foot ? <T v="foot" style={{ paddingHorizontal: 4 }}>{foot}</T> : null}
    </View>
  );
}

/** MILA wordmark with the warm gradient fill. */
export function Wordmark({ size = 30 }: { size?: number }) {
  const w = size * 3.2;
  return (
    <Svg width={w} height={size * 1.2} accessibilityLabel="MILA">
      <Defs>
        <SvgGrad id="wm" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={brand.warm1} />
          <Stop offset="1" stopColor={brand.warm2} />
        </SvgGrad>
      </Defs>
      <SvgText x={0} y={size} fill="url(#wm)" fontFamily={font.displayHeavy} fontSize={size} letterSpacing={size * 0.06}>MILA</SvgText>
    </Svg>
  );
}

// ---------------------------------------------------------------- nav bar
export function NavBar({ title, sub, back, onBack, right, dark: onDark }: { title?: string; sub?: string; back?: string; onBack?: () => void; right?: ReactNode; dark?: boolean }) {
  const { c, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const fg = onDark ? '#fff' : brand.tint;
  return (
    <View style={[styles.navbar, { paddingTop: insets.top + 4, borderBottomColor: onDark ? 'transparent' : c.sep }]}>
      {!onDark ? <BlurView intensity={60} tint={isDark ? 'dark' : 'light'} style={[StyleSheet.absoluteFill, { backgroundColor: c.bar }]} /> : null}
      <View style={{ minWidth: 60 }}>
        {back !== undefined ? (
          <Pressable onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))} hitSlop={10} style={styles.navbtn} accessibilityRole="button" accessibilityLabel={back || 'Back'}>
            <Icon name="back" size={24} color={fg} />
            {back ? <Text style={{ color: fg, fontSize: 17, fontFamily: font.body }}>{back}</Text> : null}
          </Pressable>
        ) : null}
      </View>
      <View style={styles.navTitle} pointerEvents="none">
        {title ? <Text style={[typeScale.headline, { color: onDark ? '#fff' : c.label }]} numberOfLines={1}>{title}</Text> : null}
        {sub ? <Text style={[typeScale.cap, { color: onDark ? 'rgba(255,255,255,.66)' : c.label2 }]} numberOfLines={1}>{sub}</Text> : null}
      </View>
      <View style={{ minWidth: 60, alignItems: 'flex-end' }}>{right}</View>
    </View>
  );
}

/** Bottom action area (the prototype's `.bottom`). */
export function Bottom({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const insets = useSafeAreaInsets();
  return <View style={[{ gap: 10, paddingHorizontal: 16, paddingTop: 10, paddingBottom: Math.max(insets.bottom, 12) + 8 }, style]}>{children}</View>;
}

export function Gradient({ colors, style, radial, locations }: { colors: readonly [string, string, ...string[]]; style?: StyleProp<ViewStyle>; radial?: boolean; locations?: readonly [number, number, ...number[]] }) {
  return <LinearGradient colors={colors} locations={locations} start={radial ? { x: 0.5, y: 0 } : { x: 0, y: 0 }} end={radial ? { x: 0.5, y: 1 } : { x: 1, y: 1 }} style={style} />;
}

/** Radial light, like CSS `radial-gradient(rx ry at x y, …)`. Everything is in percent of the box. */
export function Glow({ colors, stops = [0, 55, 100], at = [50, 0], size = [120, 80] }: {
  colors: readonly [string, string, string]; stops?: readonly [number, number, number]; at?: readonly [number, number]; size?: readonly [number, number];
}) {
  const id = `glow${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: colors[2] }]} pointerEvents="none">
      <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
        <Defs>
          <RadialGradient id={id} cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform={`translate(${at[0]} ${at[1]}) scale(${size[0]} ${size[1]})`}>
            {colors.map((col, i) => <Stop key={col} offset={stops[i]! / 100} stopColor={col} />)}
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

export function Loading() {
  const { c } = useTheme();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <ActivityIndicator color={c.label2} />
    </View>
  );
}

export function useBounce(trigger: unknown) {
  const s = useSharedValue(1);
  useEffect(() => {
    s.set(0.9);
    s.set(withSpring(1, { damping: 8, stiffness: 220 }));
  }, [trigger, s]);
  return useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
}

export const textStyles = StyleSheet.create({ center: { textAlign: 'center' } as TextStyle });

const styles = StyleSheet.create({
  btn: { borderRadius: radius.button, minHeight: 52, overflow: 'hidden', justifyContent: 'center' },
  btnCompact: { minHeight: 40, borderRadius: 12 },
  btnInner: { minHeight: 52, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  btnText: { fontFamily: font.semibold, fontSize: 17 },
  warmShadow: { shadowColor: brand.warm2, shadowOpacity: 0.55, shadowRadius: 14, shadowOffset: { width: 0, height: 10 }, elevation: 6 },
  chip: { borderRadius: radius.chip, minHeight: 38, paddingHorizontal: 15, justifyContent: 'center' },
  seg: { flexDirection: 'row', borderRadius: 10, padding: 2 },
  segThumb: { position: 'absolute', top: 2, bottom: 2, borderRadius: 8, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 2, marginLeft: 2 },
  segBtn: { flex: 1, minHeight: 34, alignItems: 'center', justifyContent: 'center' },
  cell: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingVertical: 11, paddingHorizontal: 16 },
  sep: { position: 'absolute', top: 0, right: 0, height: StyleSheet.hairlineWidth },
  ico: { width: 30, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  switch: { width: 51, height: 31, borderRadius: 16, padding: 2 },
  knob: { width: 27, height: 27, borderRadius: 14, backgroundColor: '#fff', shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
  pill: { borderRadius: radius.pill, paddingVertical: 6, paddingHorizontal: 11, flexDirection: 'row', gap: 6, alignItems: 'center', alignSelf: 'flex-start' },
  input: { fontFamily: font.body, fontSize: 17, borderRadius: radius.input, paddingHorizontal: 14, minHeight: 52, minWidth: 0, borderWidth: 2 },
  navbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8, paddingBottom: 8, minHeight: 56, borderBottomWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  navTitle: { position: 'absolute', left: 92, right: 92, bottom: 8, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  navbtn: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, paddingHorizontal: 8 },
});
