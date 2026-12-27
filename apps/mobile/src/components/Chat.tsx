import { StyleSheet, TextInput, View } from 'react-native';
import { brand, font, useTheme } from '../theme';
import { Icon } from './Icon';
import { Gradient, PressScale, T } from './ui';

export function Bubble({ line }: { line: { body: string; fromMe: boolean } }) {
  const { c } = useTheme();
  return (
    <View style={[styles.msg, line.fromMe ? { alignSelf: 'flex-end', backgroundColor: brand.tint, borderBottomRightRadius: 6, overflow: 'hidden' } : { alignSelf: 'flex-start', backgroundColor: c.elev, borderBottomLeftRadius: 6 }]}>
      {line.fromMe ? <Gradient colors={brand.grad} style={StyleSheet.absoluteFill} /> : null}
      <T color={line.fromMe ? '#fff' : c.label}>{line.body}</T>
    </View>
  );
}

export function Compose({ value, onChange, onSend, bottom }: { value: string; onChange: (s: string) => void; onSend: () => void; bottom: number }) {
  const { c } = useTheme();
  return (
    <View style={[styles.compose, { paddingBottom: Math.max(bottom, 8) + 4, borderTopColor: c.sep, backgroundColor: c.bar }]}>
      <TextInput value={value} onChangeText={onChange} placeholder="Say something" placeholderTextColor={c.label3} maxLength={1000} multiline rows={1}
        style={[styles.input, { backgroundColor: c.elev, color: c.label }]} accessibilityLabel="Message" />
      <PressScale onPress={onSend} disabled={!value.trim()} accessibilityRole="button" accessibilityLabel="Send"
        style={[styles.send, { backgroundColor: value.trim() ? brand.tint : c.fill2 }]}>
        {value.trim() ? <Gradient colors={brand.grad} style={[StyleSheet.absoluteFill, { borderRadius: 20 }]} /> : null}
        <View><Icon name="send" size={18} color="#fff" /></View>
      </PressScale>
    </View>
  );
}

const styles = StyleSheet.create({
  msg: { maxWidth: '78%', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 9 },
  compose: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 12, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth },
  input: { flex: 1, fontFamily: font.body, fontSize: 17, borderRadius: 20, paddingHorizontal: 14, paddingTop: 9, paddingBottom: 9, maxHeight: 120, minWidth: 0, minHeight: 40 },
  send: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
