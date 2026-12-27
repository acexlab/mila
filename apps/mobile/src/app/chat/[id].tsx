import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { MessageDto } from '@mila/shared';
import { ApiError, backend } from '../../api';
import { Bubble, Compose } from '../../components/Chat';
import { Icon } from '../../components/Icon';
import { NavBar, T } from '../../components/ui';
import { ReportSheet } from '../../features/safety/ReportSheet';
import { newId } from '../../lib/id';
import { src } from '../../lib/img';
import { qk } from '../../state/queries';
import { brand, useTheme } from '../../theme';

/** Match chat. Messages are sent with a client id so a retry never duplicates. */
export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const [report, setReport] = useState(false);
  const list = useRef<FlatList<MessageDto>>(null);
  const matches = useQuery({ queryKey: qk.matches, queryFn: () => backend.matches() });
  const m = matches.data?.find((x) => x.matchId === id);
  const msgs = useQuery({ queryKey: qk.messages(id), queryFn: () => backend.messages(id), refetchInterval: 2500 });

  useEffect(() => {
    void backend.markRead(id).then(() => qc.invalidateQueries({ queryKey: qk.matches })).catch(() => undefined);
  }, [id, msgs.data?.length, qc]);

  const send = useMutation({
    mutationFn: ({ body, clientMsgId }: { body: string; clientMsgId: string }) => backend.send(id, clientMsgId, body),
    onMutate: async ({ body, clientMsgId }) => {
      await qc.cancelQueries({ queryKey: qk.messages(id) });
      qc.setQueryData<MessageDto[]>(qk.messages(id), (old = []) => [...old, { id: clientMsgId, clientMsgId, body, fromMe: true, status: 'sent', createdAt: new Date().toISOString() }]);
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: qk.messages(id) }),
  });

  const submit = () => {
    const body = text.trim();
    if (!body) return;
    setText('');
    send.mutate({ body, clientMsgId: newId() });
  };
  const name = m?.partner.firstName ?? '';
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <NavBar title={name} sub={m ? `Matched via ${m.source === 'swipe' ? 'swipe' : m.source === 'audio' ? 'audio match' : 'random chat'}` : undefined} back="Matches" onBack={() => router.dismissTo('/(tabs)/matches')}
        right={<Pressable onPress={() => setReport(true)} hitSlop={10} accessibilityLabel="Report or block" style={{ padding: 8 }}><Icon name="more" size={24} color={brand.tint} /></Pressable>} />
      <FlatList
        ref={list}
        data={msgs.data ?? []}
        keyExtractor={(x) => x.clientMsgId}
        contentContainerStyle={{ padding: 12, gap: 8 }}
        onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
        ListHeaderComponent={
          <View style={{ alignItems: 'center', gap: 8, paddingVertical: 10 }}>
            <View style={styles.av}>{m?.partner.photoUrl ? <Image source={src(m.partner.photoUrl)} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}</View>
            <T v="headline">{name}{m ? `, ${m.partner.age}` : ''}</T>
            <T v="foot" style={{ textAlign: 'center', maxWidth: 260 }}>Keep it kind. Never share money or OTPs. Phone numbers are hidden automatically.</T>
            {m && msgs.data?.length === 0 ? m.icebreakers.slice(0, 3).map((x) => (
              <Pressable key={x.line} onPress={() => setText(x.ask)} accessibilityRole="button" accessibilityHint="Puts the question in your message" style={[styles.starter, { backgroundColor: c.elev }]}>
                <T v="foot">{x.line}</T>
                <T v="headline">{x.ask}</T>
              </Pressable>
            )) : null}
          </View>
        }
        renderItem={({ item }) => <Bubble line={item} />}
      />
      {send.error ? <T v="foot" color={brand.red} style={{ paddingHorizontal: 16 }}>{ApiError.message(send.error)}</T> : null}
      <Compose value={text} onChange={setText} onSend={submit} bottom={insets.bottom} />
      <ReportSheet open={report} onClose={() => setReport(false)} userId={m?.partner.userId} context="match_chat" contextId={id} name={name}
        onDone={() => router.dismissTo('/(tabs)/matches')} />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  starter: { alignSelf: 'stretch', borderRadius: 16, paddingHorizontal: 16, paddingVertical: 12, gap: 2 },
  av: { width: 84, height: 84, borderRadius: 42, overflow: 'hidden', backgroundColor: '#163A33' },
});
