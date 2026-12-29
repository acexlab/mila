import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { backend } from '../../api';
import { Gradient, Group, Loading, T } from '../../components/ui';
import { PushPrompt } from '../../features/push/PushPrompt';
import { timeAgo } from '../../lib/format';
import { src } from '../../lib/img';
import { qk } from '../../state/queries';
import { brand, font, useTheme } from '../../theme';

const SRC: Record<string, string> = { swipe: 'Swipe', audio: 'Audio', chat: 'Chat' };

export default function Matches() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const q = useQuery({ queryKey: qk.matches, queryFn: () => backend.matches(), refetchInterval: 10_000 });
  const { refetch } = q;
  useFocusEffect(useCallback(() => void refetch(), [refetch]));
  const all = q.data ?? [];
  const fresh = all.filter((m) => !m.lastMessage);
  const open = (id: string) => router.push({ pathname: '/chat/[id]', params: { id } });
  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 24, gap: 18 }}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />}>
      <T v="large" accessibilityRole="header">Matches</T>
      {all.length ? <PushPrompt /> : null}
      {q.isLoading ? <Loading /> : null}
      {fresh.length ? (
        <View style={{ gap: 8 }}>
          <T v="sect" style={{ paddingLeft: 2 }}>New matches</T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14 }}>
            {fresh.map((m) => (
              <Pressable key={m.matchId} onPress={() => open(m.matchId)} style={{ alignItems: 'center', gap: 6 }} accessibilityLabel={`New match ${m.partner.firstName}`}>
                <View style={styles.ring}>
                  <Gradient colors={brand.grad} style={StyleSheet.absoluteFill} />
                  <View style={[styles.ringInner, { borderColor: c.bg }]}>
                    {m.partner.photoUrl ? <Image source={src(m.partner.photoUrl)} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
                  </View>
                </View>
                <T v="foot" color={c.label}>{m.partner.firstName}</T>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}
      <View style={{ gap: 8 }}>
        <T v="sect" style={{ paddingLeft: 2 }}>Messages</T>
        {all.length ? (
          <Group>
            {all.map((m, i) => (
              <Pressable key={m.matchId} onPress={() => open(m.matchId)} style={({ pressed }) => [styles.cell, pressed && { backgroundColor: c.fill }]}
                accessibilityLabel={`${m.partner.firstName}${m.unread ? `, ${m.unread} unread` : ''}`}>
                {i > 0 ? <View style={[styles.sep, { backgroundColor: c.sep }]} /> : null}
                <View style={styles.av}>{m.partner.photoUrl ? <Image source={src(m.partner.photoUrl)} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}</View>
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                    <T v="headline">{m.partner.firstName}</T>
                    <View style={[styles.src, { backgroundColor: c.fill }]}><T v="cap" color={c.label2}>{SRC[m.source]}</T></View>
                    <View style={{ flex: 1 }} />
                    {m.lastMessage ? <T v="cap">{timeAgo(m.lastMessage.at)}</T> : null}
                  </View>
                  <T v="foot" numberOfLines={1} color={m.unread ? c.label : c.label2} style={m.unread ? { fontFamily: font.semibold } : undefined}>
                    {m.lastMessage ? `${m.lastMessage.fromMe ? 'You: ' : ''}${m.lastMessage.body}` : m.commonGround[0] ?? 'Say hi 👋'}
                  </T>
                </View>
                {m.unread ? <View style={styles.dot} /> : null}
              </Pressable>
            ))}
          </Group>
        ) : !q.isLoading ? (
          <Group style={{ padding: 20, alignItems: 'center', gap: 4 }}>
            <T v="headline">No matches yet</T>
            <T v="sub">Like someone, or try Live.</T>
          </Group>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  ring: { width: 72, height: 72, borderRadius: 36, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  ringInner: { width: 66, height: 66, borderRadius: 33, overflow: 'hidden', borderWidth: 3, backgroundColor: '#163A33' },
  cell: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  sep: { position: 'absolute', top: 0, right: 0, left: 80, height: StyleSheet.hairlineWidth },
  av: { width: 52, height: 52, borderRadius: 26, overflow: 'hidden', backgroundColor: '#163A33' },
  src: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: brand.tint },
});
