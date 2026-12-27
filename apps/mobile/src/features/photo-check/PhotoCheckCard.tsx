import type { MeDto, SelfieRejectReason } from '@mila/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ApiError, backend } from '../../api';
import { Sheet } from '../../components/Sheet';
import { Button, Group, IconTile, T } from '../../components/ui';
import { qk } from '../../state/queries';
import { brand } from '../../theme';

const REJECTED: Record<SelfieRejectReason, string> = {
  pose: "Your selfie didn't show the pose we asked for. You'll get a new one.",
  unclear: "We couldn't see your face clearly. Try again in good light, without sunglasses or a mask.",
  not_same_person: "Your selfie didn't match your profile photos. Use photos of yourself, then try again.",
};

export function checkText({ status, reason }: MeDto['photoCheck']): { title: string; body: string; button?: string } {
  switch (status) {
    case 'in_review':
      return { title: 'Checking your selfie', body: "Someone at MILA is comparing it with your photos. We'll delete it as soon as they're done, within 7 days at most." };
    case 'verified':
      return { title: 'Your photos are verified', body: 'People see a blue check next to your name. If you add a photo, the check goes away until you take a new selfie.' };
    case 'photos_changed':
      return { title: 'You have a new photo', body: 'Take a new selfie to get your blue check back.', button: 'Take a New Selfie' };
    case 'rejected':
      return { title: 'No blue check yet', body: REJECTED[reason ?? 'unclear'], button: 'Try Again' };
    case 'expired':
      return { title: 'Please try again', body: "We didn't get to your selfie in time, so we deleted it. Sorry about that.", button: 'Try Again' };
    default:
      return { title: 'Get the blue check', body: 'Take a quick selfie to show people that your photos are really you.', button: 'Verify My Photos' };
  }
}

export function PhotoCheckCard({ check }: { check: MeDto['photoCheck'] }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const remove = useMutation({
    mutationFn: () => backend.deletePhotoCheck(),
    onSuccess: async () => {
      setOpen(false);
      await qc.invalidateQueries({ queryKey: qk.me });
    },
  });
  // Switched off: nothing to offer, but whoever took part can still take it back.
  if (!check.enabled && check.status === 'none') return null;
  const t = checkText(check);
  return (
    <>
      <Group style={{ padding: 18, gap: 12 }}>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <IconTile name="shield" bg={brand.blue} />
          <T v="headline" style={{ flex: 1 }}>{t.title}</T>
        </View>
        <T v="sub">{t.body}</T>
        {t.button && check.enabled ? <Button compact title={t.button} onPress={() => router.push('/photo-check')} /> : null}
        {check.status !== 'none' ? <Button compact kind="grey" title={check.status === 'in_review' ? 'Cancel and Delete Selfie' : 'Remove My Photo Check'} onPress={() => setOpen(true)} /> : null}
      </Group>
      <Sheet open={open} onClose={() => setOpen(false)}>
        <T v="title3" style={{ textAlign: 'center' }}>Remove your photo check?</T>
        <T v="sub" style={{ textAlign: 'center' }}>We delete your selfie if we still have it, and the record of your checks. You won&apos;t have a blue check, and you can do it again any time.</T>
        {remove.error ? <T v="foot" color={brand.red}>{ApiError.message(remove.error)}</T> : null}
        <Button kind="red" title="Remove" loading={remove.isPending} onPress={() => remove.mutate()} />
        <Button kind="plain" title="Keep It" onPress={() => setOpen(false)} />
      </Sheet>
    </>
  );
}
