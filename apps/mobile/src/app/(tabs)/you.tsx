import { PlanLabel } from '@mila/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError, backend } from '../../api';
import { Sheet } from '../../components/Sheet';
import { Button, Cell, Chip, Gradient, Group, IconTile, Input, Loading, Section, Switch, T } from '../../components/ui';
import { ComplaintAnswers } from '../../features/legal/ComplaintAnswers';
import { LegalLinks } from '../../features/legal/LegalLinks';
import { PhotoCheckCard } from '../../features/photo-check/PhotoCheckCard';
import { VerifiedBadge } from '../../features/photo-check/VerifiedBadge';
import { filterCount, planEnds } from '../../features/plans/plans';
import { PushCell } from '../../features/push/PushCell';
import { NoticeCard } from '../../features/safety/NoticeCard';
import { intentLabel } from '../../lib/format';
import { qk, useMatchAnswers, useMe } from '../../state/queries';
import { useSession } from '../../state/session';
import { brand, font, useTheme } from '../../theme';

const CATS = { safety: 'Safety', intimate_image: 'Intimate image of me', privacy: 'Privacy', account: 'Account', other: 'Other' } as const;
type Cat = keyof typeof CATS;

export default function You() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const me = useMe();
  const mine = useMatchAnswers();
  const { signOut, ended } = useSession();
  const [sheet, setSheet] = useState<'delete' | 'help' | 'data' | null>(null);
  const [confirm, setConfirm] = useState('');
  const [cat, setCat] = useState<Cat>('safety');
  const [msg, setMsg] = useState('');
  const [sent, setSent] = useState(false);

  const pause = useMutation({
    mutationFn: (p: boolean) => backend.setPaused(p),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.me }),
  });
  const del = useMutation({ mutationFn: () => backend.deleteAccount(), onSuccess: () => { setSheet(null); ended(); } });
  const help = useMutation({ mutationFn: () => backend.grievance({ category: cat, message: msg.trim() }), onSuccess: () => { setSent(true); setMsg(''); void qc.invalidateQueries({ queryKey: qk.grievances }); } });

  const data = useQuery({
    queryKey: ['export'], queryFn: () => backend.exportStatus(), enabled: sheet === 'data', staleTime: 0,
    refetchInterval: (q) => (q.state.data?.status === 'pending' ? 3000 : false),
  });
  const askData = useMutation({ mutationFn: () => backend.requestExport(), onSuccess: (r) => qc.setQueryData(['export'], r) });
  // Links last 5 minutes, so fetch a new one at the moment of the tap.
  const openData = useMutation({
    mutationFn: async () => {
      const x = await backend.exportStatus();
      if (x.downloadUrl) await Linking.openURL(x.downloadUrl);
      else await data.refetch();
    },
  });

  if (!me.data) return <Loading />;
  const d = me.data;
  const l = d.limits;
  const paused = d.preferences?.paused ?? false;
  const photo = d.photos.find((p) => p.state === 'approved') ?? d.photos[0];
  return (
    <>
      <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 28, gap: 18 }}>
        <T v="large" accessibilityRole="header">You</T>
        <Group style={{ padding: 18, flexDirection: 'row', gap: 14, alignItems: 'center' }}>
          <View style={styles.av}>
            {photo ? <Image source={{ uri: photo.thumbUrl || photo.url }} style={StyleSheet.absoluteFill} contentFit="cover" /> : (
              <><Gradient colors={brand.grad} style={StyleSheet.absoluteFill} /><T color="#fff" style={{ fontFamily: font.displayHeavy, fontSize: 26 }}>{d.profile.firstName?.[0]}</T></>
            )}
          </View>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
              <T v="title3">{d.profile.firstName}, {d.profile.age}</T>
              {d.photoCheck.status === 'verified' ? <VerifiedBadge size={18} /> : null}
            </View>
            <T v="foot">{d.profile.city} · {intentLabel(d.profile.intent)}</T>
          </View>
          <Button kind="grey" compact title="Edit" style={{ paddingHorizontal: 4 }} onPress={() => router.push('/(onboarding)/profile')} />
        </Group>

        {d.notice ? <NoticeCard notice={d.notice} /> : null}
        <PhotoCheckCard check={d.photoCheck} />

        <Section title="Your plan" foot={d.plan.endsAt ? planEnds(d.plan) : undefined}>
          <Group>
            <Cell first left={<IconTile name="heart" bg={brand.warm1} />} label={PlanLabel[d.plan.current]} value="See plans" onPress={() => router.push('/plans')} />
          </Group>
        </Section>

        <Section title="Today">
          <Group>
            <Cell first label="Swipes left" value={`${Math.max(0, l.swipes.limit - l.swipes.used)} of ${l.swipes.limit}`} />
            <Cell label="Audio matches left" value={`${Math.max(0, l.audio.limit - l.audio.used)} of ${l.audio.limit}`} />
            <Cell label="Random chats left" value={`${Math.max(0, l.chats.limit - l.chats.used)} of ${l.chats.limit}`} />
            <Cell label="Resets" value="Midnight IST" />
          </Group>
        </Section>

        <Section title="Privacy and safety" foot={paused ? "You're hidden from Discover and Live. Chats stay open." : undefined}>
          <Group>
            <Cell first left={<IconTile name="sliders" bg={brand.tint} />} label="Filters" value={filterCount(d) ? `${filterCount(d)} on` : undefined} onPress={() => router.push('/filters')} />
            <Cell left={<IconTile name="you" bg={brand.blue} />} label="About you" onPress={() => router.push({ pathname: '/(onboarding)/prefs', params: { edit: '1' } })} />
            <Cell left={<IconTile name="heart" bg={brand.warm2} />} label="Your answers" value={mine.data && !Object.keys(mine.data.answers).length ? 'Answer now' : undefined} onPress={() => router.push({ pathname: '/(onboarding)/questions', params: { edit: '1' } })} />
            <Cell left={<IconTile name="lock" bg={brand.ink2} />} label="Private answers" onPress={() => router.push({ pathname: '/(onboarding)/private', params: { edit: '1' } })} />
            <Cell left={<IconTile name="lock" bg={brand.ink2} />} label="Religion" value={mine.data && !mine.data.religion ? 'Optional' : undefined} onPress={() => router.push({ pathname: '/(onboarding)/religion', params: { edit: '1' } })} />
            <Cell left={<IconTile name="eye" bg={brand.ink2} />} label="Pause my profile" right={<Switch on={paused} />} onPress={() => pause.mutate(!paused)} />
            <Cell left={<IconTile name="help" bg={brand.blue} />} label="Help and grievances" onPress={() => { setSent(false); setSheet('help'); }} />
            <Cell left={<IconTile name="shield" bg={brand.tint} />} label="Download my data" onPress={() => setSheet('data')} />
            <PushCell />
          </Group>
        </Section>
        {pause.error ? <T v="foot" color={brand.red}>{ApiError.message(pause.error)}</T> : null}

        <Section title="Legal">
          <LegalLinks contact />
        </Section>

        <Group>
          <Cell first center label="Sign Out" color={brand.tint} onPress={() => void signOut()} />
        </Group>
        <Group>
          <Cell first center label="Delete Account" color={brand.red} onPress={() => { setConfirm(''); setSheet('delete'); }} />
        </Group>
        <T v="cap" style={{ textAlign: 'center' }}>MILA beta · Your phone number is encrypted and never shown to anyone.</T>
      </ScrollView>

      <Sheet open={sheet === 'delete'} onClose={() => setSheet(null)}>
        <T v="title3" style={{ textAlign: 'center' }}>Delete your account?</T>
        <T v="sub" style={{ textAlign: 'center' }}>Your profile disappears right away and your data is deleted within 30 days, except what the law requires us to keep. This can't be undone.</T>
        <Input value={confirm} onChangeText={setConfirm} placeholder="Type DELETE to confirm" autoCapitalize="characters" accessibilityLabel="Type DELETE to confirm" />
        {del.error ? <T v="foot" color={brand.red}>{ApiError.message(del.error)}</T> : null}
        <Button kind="red" title="Delete My Account" disabled={confirm.trim() !== 'DELETE'} loading={del.isPending} onPress={() => del.mutate()} />
        <Button kind="plain" title="Keep My Account" onPress={() => setSheet(null)} />
      </Sheet>

      <Sheet open={sheet === 'data'} onClose={() => setSheet(null)}>
        <T v="title3" style={{ textAlign: 'center' }}>Download your data</T>
        <T v="sub" style={{ textAlign: 'center' }}>
          {data.data?.status === 'ready' ? 'Your file is ready. It is deleted after 24 hours. Keep it private, because it includes your phone number.'
            : data.data?.status === 'pending' ? 'Preparing your file. This usually takes a few seconds.'
            : 'Get a file with everything MILA holds about you: your profile, photos, messages you sent and your activity.'}
        </T>
        {askData.error || openData.error || data.error ? <T v="foot" color={brand.red}>{ApiError.message(askData.error ?? openData.error ?? data.error)}</T> : null}
        {data.data?.status === 'ready'
          ? <Button kind="warm" title="Download" loading={openData.isPending} onPress={() => openData.mutate()} />
          : <Button kind="warm" title={data.data?.status === 'failed' ? 'Try Again' : 'Prepare My File'} loading={askData.isPending || data.data?.status === 'pending'} onPress={() => askData.mutate()} />}
        <Button kind="plain" title="Close" onPress={() => setSheet(null)} />
      </Sheet>

      <Sheet open={sheet === 'help'} onClose={() => setSheet(null)} scroll>
        <T v="title3" style={{ textAlign: 'center' }}>Help and grievances</T>
        {sent ? (
          <>
            <T v="sub" style={{ textAlign: 'center' }}>Got it. Our grievance officer will answer here within {cat === 'intimate_image' ? '2 hours' : '7 days'}.</T>
            <Button kind="grey" title="Done" onPress={() => setSheet(null)} />
          </>
        ) : (
          <>
            <T v="foot" style={{ textAlign: 'center' }}>Tell us what happened. A person reads every message.</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {(Object.keys(CATS) as Cat[]).map((k) => <Chip key={k} label={CATS[k]} on={cat === k} onPress={() => setCat(k)} />)}
            </View>
            <Input value={msg} onChangeText={setMsg} multiline maxLength={2000} placeholder="At least 10 characters" style={{ minHeight: 110, paddingTop: 14, textAlignVertical: 'top' }} accessibilityLabel="Message" />
            {help.error ? <T v="foot" color={brand.red}>{ApiError.message(help.error)}</T> : null}
            <Button kind="warm" title="Send" disabled={msg.trim().length < 10} loading={help.isPending} onPress={() => help.mutate()} />
            <ComplaintAnswers />
          </>
        )}
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  av: { width: 64, height: 64, borderRadius: 32, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: '#163A33' },
});
