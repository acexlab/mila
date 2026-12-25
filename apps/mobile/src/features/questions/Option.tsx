import { StyleSheet, View } from 'react-native';
import { Icon } from '../../components/Icon';
import { Gradient, PressScale, T } from '../../components/ui';
import { brand, font, radius, useTheme } from '../../theme';

/** One full-width answer. */
export function Option({ label, on, multi, onPress }: { label: string; on: boolean; multi: boolean; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <PressScale haptic scale={0.98} onPress={onPress} accessibilityRole={multi ? 'checkbox' : 'radio'} accessibilityState={{ checked: on }}
      style={[styles.row, { backgroundColor: c.elev }]}>
      {on ? <Gradient colors={brand.grad} style={StyleSheet.absoluteFill} /> : null}
      <T color={on ? '#fff' : c.label} style={{ flex: 1, fontFamily: on ? font.semibold : font.medium }}>{label}</T>
      <View style={{ width: 20, opacity: on ? 1 : 0 }}><Icon name="check" size={20} color="#fff" /></View>
    </PressScale>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 60, borderRadius: radius.button, overflow: 'hidden', flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 12 },
});
