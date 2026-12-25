import { useMutation } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View, type TextInputInstance } from 'react-native';
import { ApiError, backend } from '../../api';
import { Bottom, Button, NavBar, Progress, T } from '../../components/ui';
import { prettyPhone } from '../../lib/format';
import { useSession } from '../../state/session';
import { brand, font, radius, useTheme } from '../../theme';

const LEN = 6;

export default function Otp() {
  const { c } = useTheme();
  const { phone = '', dev = '' } = useLocalSearchParams<{ phone: string; dev?: string }>();
  const { signIn } = useSession();
  const [code, setCode] = useState('');
  const [cooldown, setCooldown] = useState(30);
  const input = useRef<TextInputInstance>(null);
  const verify = useMutation({ mutationFn: (cd: string) => signIn(phone, cd) });
  const resend = useMutation({ mutationFn: () => backend.startOtp(phone), onSuccess: () => setCooldown(30) });

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);
  useEffect(() => {
    if (code.length === LEN && !verify.isPending) verify.mutate(code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <NavBar back="Back" />
      <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }} keyboardShouldPersistTaps="handled">
        <Progress step={1} />
        <T v="large" accessibilityRole="header">Enter the code</T>
        <T v="sub">Sent to +91 {prettyPhone(phone.replace('+91', ''))}.</T>
        <Pressable onPress={() => input.current?.focus()} accessibilityLabel="One-time code" style={{ flexDirection: 'row', gap: 8 }}>
          {Array.from({ length: LEN }, (_, i) => (
            <View key={i} style={{
              flex: 1, minHeight: 60, borderRadius: radius.input, backgroundColor: c.elev, alignItems: 'center', justifyContent: 'center',
              borderWidth: 2, borderColor: i === code.length ? brand.tint : 'transparent',
            }}>
              <T style={{ fontSize: 26, fontFamily: font.semibold }}>{code[i] ?? ''}</T>
            </View>
          ))}
        </Pressable>
        <TextInput
          ref={input} value={code} onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, LEN))} autoFocus keyboardType="number-pad"
          textContentType="oneTimeCode" autoComplete={Platform.OS === 'web' ? 'one-time-code' : 'sms-otp'} maxLength={LEN} style={{ position: 'absolute', opacity: 0, height: 1, width: 1 }}
        />
        {verify.error ? <T v="foot" color={brand.red}>{ApiError.message(verify.error)}</T> : null}
        {__DEV__ && dev ? <T v="foot">Dev code: {dev}</T> : null}
        <Button kind="plain" textColor={cooldown > 0 ? c.label3 : brand.tint} disabled={cooldown > 0} loading={resend.isPending}
          title={cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend Code'} onPress={() => resend.mutate()} />
      </ScrollView>
      <Bottom>
        <Button kind="warm" title="Verify" disabled={code.length !== LEN} loading={verify.isPending} onPress={() => verify.mutate(code)} />
      </Bottom>
    </KeyboardAvoidingView>
  );
}
