import { useEffect, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { duration, ease, radius, useTheme } from '../theme';

/** Bottom sheet (prototype `.sheet`): drawer easing, drag the grabber down to dismiss. */
export function Sheet({ open, onClose, children, scroll }: { open: boolean; onClose: () => void; children: ReactNode; scroll?: boolean }) {
  const { c, reduceMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const y = useSharedValue(800);
  const fade = useSharedValue(0);
  useEffect(() => {
    if (open) {
      y.set(reduceMotion ? 0 : withTiming(0, { duration: duration.sheet, easing: ease.drawer }));
      fade.set(withTiming(1, { duration: duration.fast }));
    } else {
      y.set(800);
      fade.set(0);
    }
  }, [open, y, fade, reduceMotion]);
  const close = () => {
    y.set(withTiming(800, { duration: duration.fast, easing: ease.out }));
    fade.set(withTiming(0, { duration: duration.fast }, () => scheduleOnRN(onClose)));
  };
  const pan = usePanGesture({
    activeOffsetY: 8,
    onUpdate: (e) => {
      'worklet';
      y.set(Math.max(0, e.translationY));
    },
    onDeactivate: (e) => {
      'worklet';
      if (e.translationY > 120 || e.velocityY > 900) {
        y.set(withTiming(800, { duration: duration.fast, easing: ease.out }));
        fade.set(withTiming(0, { duration: duration.fast }, () => scheduleOnRN(onClose)));
      } else y.set(withTiming(0, { duration: duration.base, easing: ease.out }));
    },
  });
  const sheet = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const scrim = useAnimatedStyle(() => ({ opacity: fade.value }));
  const Body = scroll ? ScrollView : View;
  return (
    <Modal visible={open} transparent animationType="none" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }, scrim]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close" />
      </Animated.View>
      <Animated.View style={[styles.sheet, { backgroundColor: c.bg, paddingBottom: insets.bottom + 12, maxHeight: '92%' }, sheet]} accessibilityViewIsModal>
        <GestureDetector gesture={pan}>
          <View style={styles.grabZone}><View style={[styles.grab, { backgroundColor: c.fill2 }]} /></View>
        </GestureDetector>
        <Body contentContainerStyle={scroll ? styles.body : undefined} style={scroll ? undefined : styles.body}>{children}</Body>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, overflow: 'hidden' },
  grabZone: { alignItems: 'center', paddingTop: 8, paddingBottom: 6 },
  grab: { width: 36, height: 5, borderRadius: 3 },
  body: { paddingHorizontal: 16, gap: 14, paddingBottom: 8 },
});
