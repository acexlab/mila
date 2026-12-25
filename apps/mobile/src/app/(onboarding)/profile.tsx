import { MAX_INTERESTS, MIN_APPROVED_PHOTOS, MIN_INTERESTS } from '@mila/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import type { MeDto } from '@mila/shared';
import { ApiError, backend, MOCK, type Catalog } from '../../api';
import { Bottom, Button, Chip, Gradient, Input, Loading, NavBar, PressScale, Progress, Section, T } from '../../components/ui';
import { pickPhoto } from '../../lib/photos';
import { qk, useCatalog, useMe } from '../../state/queries';
import { brand, useTheme } from '../../theme';

export default function ProfileStep() {
  const me = useMe();
  const cat = useCatalog();
  if (!me.data || !cat.data) return <Loading />;
  return <ProfileForm me={me.data} cat={cat.data} />;
}

function Tile({ pos, big, uri, state, busy, onPress }: { pos: number; big?: boolean; uri?: string; state?: string; busy: boolean; onPress: (pos: number) => void }) {
  const { c } = useTheme();
  return (
    <PressScale onPress={() => onPress(pos)} accessibilityLabel={big ? 'Add main photo' : 'Add photo'} outerStyle={{ flex: 1 }} style={[styles.tile, { backgroundColor: c.elev }]}>
      {uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" /> : big ? (
        <>
          <Gradient colors={brand.grad} style={StyleSheet.absoluteFill} />
          <T style={{ fontSize: 34, color: '#fff' }}>+</T>
          <T v="headline" color="#fff">Main photo</T>
        </>
      ) : <T style={{ fontSize: 26 }} color={c.label3}>+</T>}
      {busy ? <View style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: 'rgba(0,0,0,0.35)' }]}><ActivityIndicator color="#fff" /></View> : null}
      {state === 'pending' && !busy ? <View style={styles.badge}><T v="cap" color="#fff">In review</T></View> : null}
      {state === 'rejected' ? <View style={[styles.badge, { backgroundColor: brand.red }]}><T v="cap" color="#fff">Rejected</T></View> : null}
    </PressScale>
  );
}

function ProfileForm({ me, cat }: { me: MeDto; cat: Catalog }) {
  const { c } = useTheme();
  const qc = useQueryClient();
  const [name, setName] = useState(me.profile.firstName ?? '');
  const [promptId, setPromptId] = useState<number | null>(me.prompts[0]?.promptId ?? cat.prompts[0]?.id ?? null);
  const [answer, setAnswer] = useState(me.prompts[0]?.answer ?? '');
  const [interests, setInterests] = useState<number[]>(me.interests.map((x) => x.id));
  const [local, setLocal] = useState<Record<number, string>>({});
  const [uploading, setUploading] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const editing = !!me.profile.completedAt;
  const photos = me.photos;
  const slot = (pos: number) => photos.find((p) => p.position === pos);
  const photoCount = new Set([...photos.filter((p) => p.state !== 'rejected').map((p) => p.position), ...Object.keys(local).map(Number)]).size;

  async function addPhoto(pos: number) {
    setErr(null);
    const uri = await pickPhoto();
    if (!uri) return;
    setLocal((l) => ({ ...l, [pos]: uri }));
    setUploading(pos);
    try {
      await backend.uploadPhoto(uri, pos);
      await qc.invalidateQueries({ queryKey: qk.me });
    } catch (e) {
      setLocal((l) => { const n = { ...l }; delete n[pos]; return n; });
      setErr(ApiError.message(e));
    } finally {
      setUploading(null);
    }
  }

  const save = useMutation({
    mutationFn: async () => {
      await backend.saveProfile({ firstName: name.trim() });
      if (promptId) await backend.savePrompts([{ promptId, answer: answer.trim() }]);
      await backend.saveInterests(interests);
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: qk.me });
      if (editing) router.back();
      else router.push('/(onboarding)/prefs');
    },
  });

  const prompt = cat.prompts.find((p) => p.id === promptId);
  const ready = name.trim().length >= 1 && answer.trim().length >= 1 && interests.length >= MIN_INTERESTS && (editing || MOCK || photoCount >= MIN_APPROVED_PHOTOS);

  const tile = (pos: number, big?: boolean) => (
    <Tile pos={pos} big={big} uri={local[pos] ?? slot(pos)?.url} state={slot(pos)?.state} busy={uploading === pos} onPress={(p) => void addPhoto(p)} />
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <NavBar title={editing ? 'Edit profile' : undefined} back={editing ? 'You' : undefined} />
      <ScrollView contentContainerStyle={{ padding: 20, gap: 18 }} keyboardShouldPersistTaps="handled">
        {editing ? null : <Progress step={3} />}
        {editing ? null : <T v="large" accessibilityRole="header">Show who you are</T>}
        <View style={{ flexDirection: 'row', gap: 8, height: 260 }}>
          <View style={{ flex: 2 }}>{tile(0, true)}</View>
          <View style={{ flex: 1, gap: 8 }}>{tile(1)}{tile(2)}</View>
        </View>
        <T v="foot" style={{ marginTop: -8 }}>Add at least 2 photos. Clear face, no group shots. Every photo is reviewed.{MOCK ? ' You can skip this in the demo.' : ''}</T>
        <Section title="First name">
          <Input value={name} onChangeText={setName} maxLength={20} autoCapitalize="words" textContentType="givenName" accessibilityLabel="First name" />
        </Section>
        <Section title={prompt?.text ?? 'Prompt'} foot="Don't share phone numbers or handles. They're hidden automatically.">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 4 }}>
            {cat.prompts.slice(0, 4).map((p) => <Chip key={p.id} label={p.text} on={p.id === promptId} onPress={() => setPromptId(p.id)} />)}
          </View>
          <Input value={answer} onChangeText={setAnswer} maxLength={150} multiline style={{ minHeight: 76, paddingTop: 14, textAlignVertical: 'top' }} accessibilityLabel={prompt?.text} />
        </Section>
        <Section title={`Interests · ${interests.length}/${MAX_INTERESTS}`} foot={`Pick ${MIN_INTERESTS} to ${MAX_INTERESTS}.`}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {cat.interests.map((i) => {
              const on = interests.includes(i.id);
              return <Chip key={i.id} label={i.label} on={on} warm onPress={() => setInterests((s) => (on ? s.filter((x) => x !== i.id) : s.length < MAX_INTERESTS ? [...s, i.id] : s))} />;
            })}
          </View>
        </Section>
        {err || save.error ? <T v="foot" color={brand.red}>{err ?? ApiError.message(save.error)}</T> : null}
      </ScrollView>
      <Bottom>
        <Button kind="warm" title={editing ? 'Save' : 'Continue'} disabled={!ready} loading={save.isPending} onPress={() => save.mutate()} />
      </Bottom>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  tile: { flex: 1, borderRadius: 18, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', gap: 4 },
  center: { alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', left: 8, bottom: 8, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
});
