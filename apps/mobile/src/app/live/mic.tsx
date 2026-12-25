import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { ApiError, backend } from '../../api';
import { Icon } from '../../components/Icon';
import { Bottom, Button, Glow, T } from '../../components/ui';
import { micStatus, requestMic } from '../../features/live/audio/mic';
import { brand, font } from '../../theme';

const HOW = Platform.OS === 'web' ? 'In Safari, tap the page menu beside the address, then Website Settings, and set Microphone to Allow. If you opened MILA inside another app, open the link in Safari.'
  : Platform.OS === 'ios' ? 'Open Settings, tap MILA, then turn on Microphone.' : 'Open Settings, tap Permissions, then Microphone, and choose "Allow only while using the app".';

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
      <Glow colors={brand.liveGrad} />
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
            <View style={styles.fact}><Icon name="lock" size={18} color={brand.warm1} /><T v="sub" color="#fff" style={styles.factText}>Calls are never recorded</T></View>
            <View style={styles.fact}><Icon name="eyeoff" size={18} color={brand.warm1} /><T v="sub" color="#fff" style={styles.factText}>Photos stay blurred until you both say yes</T></View>
          </View>
        ) : null}
        {err ? <T v="foot" color={brand.red} style={{ textAlign: 'center' }}>{err}</T> : null}
      </View>
      <Bottom>
        {blocked ? (
          <>
            {Platform.OS === 'web' ? null : <Button kind="warm" title="Open Settings" onPress={() => void Linking.openSettings()} />}
            <Button kind={Platform.OS === 'web' ? 'warm' : 'glass'} title="I've turned it on" loading={busy} onPress={() => void (Platform.OS === 'web' ? allow() : recheck())} />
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
  fact: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  factText: { fontFamily: font.medium },
  facts: { gap: 12, marginTop: 6, padding: 14, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.08)' },
});
