import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View, type TextInputInstance } from 'react-native';
import { ApiError, backend } from '../../api';
import { Bottom, Button, Group, IconTile, Input, NavBar, Progress, Section, T } from '../../components/ui';
import { qk } from '../../state/queries';
import { useSession } from '../../state/session';
import { brand, useTheme } from '../../theme';

/** A02: date of birth → server decides. Under 18 is final (account restricted, no retry). */
export default function Age() {
  const { c } = useTheme();
  const qc = useQueryClient();
  const { signOut } = useSession();
  const [dd, setDd] = useState('');
  const [mm, setMm] = useState('');
  const [yyyy, setYyyy] = useState('');
  const mRef = useRef<TextInputInstance>(null);
  const yRef = useRef<TextInputInstance>(null);
  const iso = `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
  const valid = yyyy.length === 4 && +mm >= 1 && +mm <= 12 && +dd >= 1 && +dd <= 31;
  const check = useMutation({
    mutationFn: () => backend.ageCheck(iso),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: qk.me });
      router.replace('/(onboarding)/profile');
    },
  });
  const underage = check.error instanceof ApiError && check.error.reason === 'UNDERAGE';

  if (underage) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, padding: 24, justifyContent: 'center', gap: 14 }}>
        <T v="large" accessibilityRole="header">MILA is for adults</T>
        <T v="sub">You need to be 18 or older to use MILA. This decision can't be changed in the app.</T>
        <Button kind="grey" title="Sign Out" onPress={() => void signOut()} />
      </View>
    );
  }
  const num = (s: string, n: number) => s.replace(/\D/g, '').slice(0, n);
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <NavBar />
      <ScrollView contentContainerStyle={{ padding: 20, gap: 18 }} keyboardShouldPersistTaps="handled">
        <Progress step={2} />
        <T v="large" accessibilityRole="header">Let's confirm you're 18+</T>
        <Section title="Date of birth" foot="Only your age is shown, never your birth date. You can't change it later.">
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Input style={{ flex: 1, flexBasis: 0, minWidth: 0, textAlign: 'center' }} placeholder="DD" value={dd} keyboardType="number-pad" accessibilityLabel="Day"
              onChangeText={(t) => { setDd(num(t, 2)); if (t.length >= 2) mRef.current?.focus(); }} />
            <Input ref={mRef} style={{ flex: 1, flexBasis: 0, minWidth: 0, textAlign: 'center' }} placeholder="MM" value={mm} keyboardType="number-pad" accessibilityLabel="Month"
              onChangeText={(t) => { setMm(num(t, 2)); if (t.length >= 2) yRef.current?.focus(); }} />
            <Input ref={yRef} style={{ flex: 1.5, flexBasis: 0, minWidth: 0, textAlign: 'center' }} placeholder="YYYY" value={yyyy} keyboardType="number-pad" accessibilityLabel="Year"
              onChangeText={(t) => setYyyy(num(t, 4))} />
          </View>
        </Section>
        <Group style={{ padding: 18, gap: 12 }}>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <IconTile name="shield" bg={brand.blue} />
            <T v="headline">Selfie verification</T>
          </View>
          <T v="sub">A 5-second video selfie will prove you're a real adult and earn the blue check. It arrives in a later beta update. No one else sees it.</T>
        </Group>
        {check.error && !underage ? <T v="foot" color={brand.red}>{ApiError.message(check.error)}</T> : null}
      </ScrollView>
      <Bottom>
        <Button kind="warm" title="Continue" disabled={!valid} loading={check.isPending} onPress={() => check.mutate()} />
      </Bottom>
    </KeyboardAvoidingView>
  );
}
