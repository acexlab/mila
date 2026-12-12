import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { ApiError, backend } from '../../api';
import { Icon } from '../../components/Icon';
import { Bottom, Button, Gradient, T } from '../../components/ui';
import { micStatus, requestMic } from '../../features/live/audio/mic';
import { brand, font } from '../../theme';

const HOW = Platform.OS === 'ios' ? 'Open Settings, tap MILA, then turn on Microphone.' : 'Open Settings, tap Permissions, then Microphone, and choose "Allow only while using the app".';

/**
 * Shown before the first audio match (and if the call screen finds the microphone turned off).
 * We explain first, then show the system prompt. If the answer is no, the user never enters the queue.
 */
export default function MicPermission() {
  const { blocked: startBlocked } = useLocalSearchParams<{ blocked?: string }>();
  const [blocked, setBlocked] = useState(startBlocked === '1');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const join = async () => {
    await backend.liveJoin('audio');
    router.replace({ pathname: '/live/queue', params: { mode: 'audio' } });
  };

  const allow = async () => {
    setBusy(true);
    setErr(null);
    try {
      const s = await requestMic();
      if (s === 'granted') await join();
      else setBlocked(s === 'blocked' || Platform.OS === 'ios');
    } catch (e) {
      setErr(ApiError.message(e));
    } finally {
      setBusy(false);
    }
  };

  const recheck = async () => {
    if ((await micStatus()) === 'granted') {
      setBusy(true);
      await join().catch((e: unknown) => setErr(ApiError.message(e)));
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <Gradient radial colors={brand.liveGrad} style={StyleSheet.absoluteFill} />
      <View style={styles.body}>
        <View style={styles.icon}><Icon name={blocked ? 'micoff' : 'mic'} size={40} color="#fff" /></View>
        <T v="title2" color="#fff" accessibilityRole="header" style={{ textAlign: 'center' }}>
          {blocked ? 'Microphone is off' : 'Audio match needs your microphone'}
        </T>
        <T v="sub" color="rgba(255,255,255,0.75)" style={styles.text}>
          {blocked
            ? `MILA can't use your microphone, so audio matches are off. ${HOW}`
            : 'You talk for one minute with one person. Your microphone is only on during the call.'}
        </T>
        {!blocked ? (
          <View style={styles.facts}>
            <T v="foot" color="#fff" style={{ fontFamily: font.medium }}>🔒  Calls are never recorded</T>
            <T v="foot" color="#fff" style={{ fontFamily: font.medium }}>🙈  Photos stay blurred until you both say yes</T>
          </View>
        ) : null}
        {err ? <T v="foot" color={brand.red} style={{ textAlign: 'center' }}>{err}</T> : null}
      </View>
      <Bottom>
        {blocked ? (
          <>
            <Button kind="warm" title="Open Settings" onPress={() => void Linking.openSettings()} />
            <Button kind="glass" title="I've turned it on" loading={busy} onPress={() => void recheck()} />
          </>
        ) : (
          <Button kind="warm" title="Allow microphone" loading={busy} onPress={() => void allow()} />
        )}
        <Button kind="glass" title="Not now" onPress={() => router.dismissTo('/(tabs)/live')} />
      </Bottom>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 14 },
  icon: { width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.12)', marginBottom: 6 },
  text: { textAlign: 'center', maxWidth: 320 },
  facts: { gap: 8, marginTop: 6, padding: 14, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.08)' },
});
