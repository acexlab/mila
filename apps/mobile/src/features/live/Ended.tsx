import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { Bottom, Button, Gradient, T } from '../../components/ui';
import { brand } from '../../theme';

/** A session that ended without a decision (skipped, reported, connection failed). */
export function Ended({ title = 'Session ended', sub = 'No quota is used for calls that never connected.' }: { title?: string; sub?: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Gradient radial colors={brand.liveGrad} style={StyleSheet.absoluteFill} />
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 10 }}>
        <T v="title2" color="#fff" accessibilityRole="header">{title}</T>
        <T v="sub" color="rgba(255,255,255,0.72)" style={{ textAlign: 'center', maxWidth: 300 }}>{sub}</T>
      </View>
      <Bottom>
        <Button kind="warm" title="Back to Live" onPress={() => router.dismissTo('/(tabs)/live')} />
      </Bottom>
    </View>
  );
}
