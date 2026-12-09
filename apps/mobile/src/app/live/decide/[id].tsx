import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { ApiError, backend } from '../../../api';
import { Bottom, Button, Gradient, Loading, T } from '../../../components/ui';
import { Ended } from '../../../features/live/Ended';
import { useLiveSession, useNow } from '../../../features/live/useLive';
import { clock } from '../../../lib/format';
import { src } from '../../../lib/img';
import { qk } from '../../../state/queries';
import { brand } from '../../../theme';

/** Private yes/no after a Live session. Photos unblur only when both say yes (server decides). */
export default function Decide() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const s = useLiveSession(id, 1500);
  const now = useNow();
  const decide = useMutation({
    mutationFn: (d: 'continue' | 'pass') => backend.liveDecide(id, d),
    onSuccess: () => void s.refetch(),
  });
  const d = s.data;

  useEffect(() => {
    if (d?.matchId) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      void qc.invalidateQueries({ queryKey: qk.matches });
      router.replace({ pathname: '/match/[id]', params: { id: d.matchId, name: d.partner.firstName, source: d.mode } });
    }
  }, [d?.matchId, d?.partner.firstName, d?.mode, qc]);

  if (!d) return <Loading />;
  const deadline = d.decisionDeadline ? Date.parse(d.decisionDeadline) : 0;
  const expired = deadline > 0 && deadline < now;
  if (d.myDecision === 'pass' || (d.state === 'decided' && !d.matchId) || (expired && !d.matchId)) {
    return <Ended title="No match this time" sub="That's okay. Your answer stays private, and there's always another conversation." />;
  }
  const waiting = d.myDecision === 'continue';
  const p = d.partner;
  return (
    <View style={{ flex: 1 }}>
      <Gradient radial colors={brand.liveGrad} style={StyleSheet.absoluteFill} />
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: 20, padding: 24 }}>
        <View style={styles.av}>
          {p.blurredPhotoUrl ? <Image source={src(p.blurredPhotoUrl)} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={typeof p.blurredPhotoUrl !== 'string' ? 40 : 0} /> : null}
        </View>
        <T v="hero" color="#fff" style={{ fontSize: 38, lineHeight: 42, textAlign: 'center' }} accessibilityRole="header">
          {waiting ? `Waiting for ${p.firstName}…` : `Keep in touch with ${p.firstName}?`}
        </T>
        <T v="sub" color="rgba(255,255,255,0.72)" style={{ textAlign: 'center', maxWidth: 290 }}>
          {waiting ? "You said yes. We'll tell you if it's mutual." : "Your answer is private. If you both say yes, photos unblur and you're matched."}
        </T>
        {deadline ? <T v="foot" color="rgba(255,255,255,0.5)">{clock(deadline - now)} to decide</T> : null}
        {decide.error ? <T v="foot" color={brand.stampPass}>{ApiError.message(decide.error)}</T> : null}
      </View>
      <Bottom>
        {waiting ? <Button kind="glass" title="Back to Live" onPress={() => router.dismissTo('/(tabs)/live')} /> : (
          <>
            <Button kind="warm" title="Yes, Continue" loading={decide.isPending && decide.variables === 'continue'} onPress={() => decide.mutate('continue')} />
            <Button kind="glass" title="Pass" loading={decide.isPending && decide.variables === 'pass'} onPress={() => decide.mutate('pass')} />
          </>
        )}
      </Bottom>
    </View>
  );
}

const styles = StyleSheet.create({
  av: { width: 170, height: 170, borderRadius: 85, overflow: 'hidden', backgroundColor: '#163A33', borderWidth: 3, borderColor: 'rgba(255,255,255,0.85)' },
});
