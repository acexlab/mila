import { SELFIE_POSES } from '@mila/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { ApiError, backend, type PhotoCheckStartDto } from '../api';
import { Icon } from '../components/Icon';
import { Bottom, Button, Group, NavBar, Switch, T } from '../components/ui';
import { takeSelfie } from '../lib/photos';
import { qk } from '../state/queries';
import { brand, font, useTheme } from '../theme';

const STEPS = [
  ['We show you a pose', 'It is a different one each time, so nobody can use an old picture of you.'],
  ['You take a selfie', 'Your face needs to be clear. No sunglasses, mask or filter.'],
  ['Someone at MILA compares it', 'If it matches your photos, you get the blue check.'],
] as const;

/** Consent, then the pose, then the selfie. The server picks the pose and staff decide. */
export default function PhotoCheck() {
  const { c } = useTheme();
  const qc = useQueryClient();
  const [agree, setAgree] = useState(false);
  const [check, setCheck] = useState<PhotoCheckStartDto | null>(null);
  const [selfie, setSelfie] = useState<string | null>(null);

  const start = useMutation({ mutationFn: () => backend.startPhotoCheck(), onSuccess: (r) => { setSelfie(null); setCheck(r); } });
  const take = useMutation({ mutationFn: takeSelfie, onSuccess: (uri) => { if (uri) setSelfie(uri); } });
  const send = useMutation({
    mutationFn: () => backend.sendSelfie(check!, selfie!),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: qk.me });
      if (router.canGoBack()) router.back();
      else router.replace('/(tabs)/you');
    },
  });
  // The pose ran out or the check was closed: only a new pose helps.
  const over = send.error instanceof ApiError && send.error.code === 'CONFLICT';
  const error = send.error ?? take.error ?? start.error;
  const pose = check && SELFIE_POSES[check.pose];
  const again = () => { send.reset(); take.mutate(); };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <NavBar back="You" title="Photo check" />
      <ScrollView contentContainerStyle={{ padding: 20, gap: 18 }}>
        {!pose ? (
          <>
            <View style={{ gap: 8 }}>
              <T v="large" accessibilityRole="header">Show that it&apos;s really you</T>
              <T v="sub">People with a blue check have photos that match a selfie. It takes about a minute, and it is optional.</T>
            </View>
            <Group style={{ padding: 18, gap: 16 }}>
              {STEPS.map(([title, body], i) => (
                <View key={title} style={{ flexDirection: 'row', gap: 14 }}>
                  <T style={{ fontFamily: font.display, fontSize: 22, lineHeight: 26, width: 18 }} color={brand.tint}>{i + 1}</T>
                  <View style={{ flex: 1, gap: 2 }}>
                    <T v="headline">{title}</T>
                    <T v="sub">{body}</T>
                  </View>
                </View>
              ))}
            </Group>
            <Group>
              <Pressable onPress={() => setAgree((a) => !a)} accessibilityRole="switch" accessibilityState={{ checked: agree }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 }}>
                <Icon name="lock" size={20} color={c.label2} />
                <T v="sub" color={c.label} style={{ flex: 1 }}>MILA staff may compare my selfie with my profile photos. MILA deletes the selfie after the decision, within 7 days at most.</T>
                <Switch on={agree} />
              </Pressable>
            </Group>
            <T v="foot" style={{ paddingHorizontal: 4 }}>Other people never see your selfie. A person compares the pictures; we don&apos;t use face recognition. You can take this back any time in You.</T>
          </>
        ) : (
          <>
            <View style={{ gap: 6, alignItems: 'center' }}>
              {selfie ? null : <T style={{ fontSize: 84, lineHeight: 104 }} accessible={false}>{pose.emoji}</T>}
              <T v="large" accessibilityRole="header" style={{ textAlign: 'center' }}>{selfie ? 'Is this clear?' : pose.title}</T>
              <T v="sub" style={{ textAlign: 'center' }}>{selfie ? `${pose.how} We should see your whole face.` : `${pose.how} Then take the selfie within 10 minutes.`}</T>
            </View>
            {selfie ? <Image source={{ uri: selfie }} style={{ width: '78%', alignSelf: 'center', aspectRatio: 3 / 4, borderRadius: 20, backgroundColor: c.fill }} contentFit="cover" accessibilityLabel="Your selfie" /> : null}
          </>
        )}
        {error ? <T v="foot" color={brand.red} accessibilityRole="alert" style={{ textAlign: 'center' }}>{ApiError.message(error)}</T> : null}
      </ScrollView>
      <Bottom>
        {!pose || over ? (
          <Button kind="warm" title={over ? 'Get a New Pose' : 'Show My Pose'} disabled={!agree} loading={start.isPending} onPress={() => { send.reset(); start.mutate(); }} />
        ) : selfie ? (
          <>
            <Button kind="warm" title="Send Selfie" loading={send.isPending} onPress={() => send.mutate()} />
            <Button kind="plain" title="Take Another" disabled={send.isPending} onPress={again} />
          </>
        ) : (
          <Button kind="warm" title="Take Selfie" loading={take.isPending} onPress={again} />
        )}
      </Bottom>
    </View>
  );
}
