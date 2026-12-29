import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Bubble, Compose } from '../../../components/Chat';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError, backend, type ChatLine } from '../../../api';
import { Icon } from '../../../components/Icon';
import { Button, Loading, NavBar, PressScale, T } from '../../../components/ui';
import { Ended } from '../../../features/live/Ended';
import { useLiveSession, useNow } from '../../../features/live/useLive';
import { ReportSheet } from '../../../features/safety/ReportSheet';
import { clock } from '../../../lib/format';
import { newId } from '../../../lib/id';
import { src } from '../../../lib/img';
import { qk } from '../../../state/queries';
import { brand, font, radius, useTheme } from '../../../theme';

/** Five-minute random text chat. Photo stays blurred; both tapping Like creates a match early. */
export default function RandomChat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const s = useLiveSession(id, 2000);
  const now = useNow();
  const [text, setText] = useState('');
  const [report, setReport] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const list = useRef<FlatList<ChatLine>>(null);

  const lines = useQuery({
    queryKey: qk.liveLines(id),
    queryFn: () => backend.liveMessages(id),
    refetchInterval: 1500,
  });
  const send = useMutation({
    mutationFn: (body: string) => backend.liveSend(id, newId(), body),
    onSuccess: () => void lines.refetch(),
    onError: (e) => setErr(ApiError.message(e)),
  });
  const like = useMutation({ mutationFn: () => backend.liveLike(id), onSuccess: () => void s.refetch() });
  const skip = useMutation({
    mutationFn: async () => {
      await backend.liveSkip(id);
      await backend.liveJoin('chat');
    },
    onSuccess: () => router.replace({ pathname: '/live/queue', params: { mode: 'chat' } }),
    onError: () => router.dismissTo('/(tabs)/live'), // no chats left today, or the chat had just ended
  });
  const end = useMutation({ mutationFn: () => backend.liveLeave(id), onSuccess: () => void s.refetch() });
  const d = s.data;

  useEffect(() => {
    if (!d) return;
    if (d.matchId) {
      void qc.invalidateQueries({ queryKey: qk.matches });
      router.replace({ pathname: '/match/[id]', params: { id: d.matchId, name: d.partner.firstName, source: 'chat' } });
    } else if ((d.state === 'ended' || d.state === 'decided') && d.decisionDeadline) {
      router.replace({ pathname: '/live/decide/[id]', params: { id } });
    }
  }, [d, id, qc]);

  if (!d) return <Loading />;
  if (['ended', 'decided', 'failed'].includes(d.state) && !d.decisionDeadline && !d.matchId) {
    return end.isSuccess
      ? <Ended title="You ended the chat" sub="Next time, tap Like before you go if you want to keep in touch." />
      : <Ended title="Chat ended" sub="They left the chat. Plenty more people to meet." />;
  }
  const left = d.endsAt ? Date.parse(d.endsAt) - now : 300_000;
  const p = d.partner;
  const submit = () => {
    const b = text.trim();
    if (!b) return;
    setErr(null);
    setText('');
    send.mutate(b);
  };
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <NavBar title={`${p.firstName}, ${p.age}`} sub={`Random chat${p.sharedInterests.length ? ` · Both into ${p.sharedInterests[0]}` : ''}`}
        right={<Pressable onPress={() => setReport(true)} hitSlop={10} accessibilityLabel="Report or block" style={{ padding: 8 }}><Icon name="more" size={24} color={brand.tint} /></Pressable>} />
      <View style={[styles.session, { backgroundColor: c.elev }]}>
        <View style={styles.av}>
          {p.blurredPhotoUrl ? <Image source={src(p.blurredPhotoUrl)} style={StyleSheet.absoluteFill} blurRadius={typeof p.blurredPhotoUrl !== 'string' ? 20 : 0} /> : null}
        </View>
        <View style={{ flex: 1 }}>
          <T v="headline" style={{ fontSize: 15 }}>Session ends in <T v="headline" color={left < 30_000 ? brand.red : brand.tint} style={{ fontSize: 15, fontVariant: ['tabular-nums'] }}>{clock(left)}</T></T>
          <T v="cap">Photo unblurs if you both tap Like</T>
        </View>
        <PressScale onPress={() => like.mutate()} disabled={d.iLiked || like.isPending} accessibilityRole="button" accessibilityLabel={d.iLiked ? 'Liked' : 'Like'}
          style={[styles.like, { backgroundColor: d.iLiked ? c.fill : brand.tint }]}>
          <Icon name={d.iLiked ? 'check' : 'heart'} size={14} color={d.iLiked ? c.label : '#fff'} />
          <T v="foot" color={d.iLiked ? c.label : '#fff'} style={{ fontFamily: font.semibold }}>{d.iLiked ? 'Liked' : 'Like'}</T>
        </PressScale>
      </View>
      <FlatList
        ref={list}
        data={lines.data ?? []}
        keyExtractor={(m) => m.id}
        contentContainerStyle={{ padding: 12, gap: 8 }}
        onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
        ListHeaderComponent={
          <View style={[styles.ice, { backgroundColor: c.elev }]}>
            <T v="cap" color={brand.tint} style={{ fontFamily: font.bold, textTransform: 'uppercase', letterSpacing: 1 }}>Icebreaker</T>
            <T v="headline">{p.icebreakers[0] ? `${p.icebreakers[0].line}. ${p.icebreakers[0].ask}` : 'Biryani or puttu for dinner? Defend your answer.'}</T>
          </View>
        }
        renderItem={({ item }) => <Bubble line={item} />}
      />
      {err ? <T v="foot" color={brand.red} style={{ paddingHorizontal: 16 }}>{err}</T> : null}
      <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingBottom: 8 }}>
        <Button compact style={{ flex: 1 }} kind="grey" title="Skip to next" icon={<Icon name="skip" size={16} color={c.label} />} loading={skip.isPending} onPress={() => skip.mutate()} />
        <Button compact style={{ flex: 1 }} kind="grey" textColor={brand.red} title="End chat" loading={end.isPending} onPress={() => end.mutate()} />
      </View>
      <Compose value={text} onChange={setText} onSend={submit} bottom={insets.bottom} />
      <ReportSheet open={report} onClose={() => setReport(false)} context="random_chat" contextId={id} name={p.firstName} onDone={() => router.dismissTo('/(tabs)/live')} />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  session: { flexDirection: 'row', alignItems: 'center', gap: 12, margin: 12, marginBottom: 0, padding: 12, borderRadius: radius.group },
  av: { width: 40, height: 40, borderRadius: 20, overflow: 'hidden', backgroundColor: '#163A33' },
  like: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 },
  ice: { borderRadius: 16, padding: 14, gap: 4, marginBottom: 4 },
});
