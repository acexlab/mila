import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { ApiError, backend, MOCK } from '../../api';
import { RecaptchaNote } from '../../features/legal/RecaptchaNote';
import { Bottom, Button, Input, NavBar, Progress, T } from '../../components/ui';
import { digits, isIndianMobile, prettyPhone } from '../../lib/format';
import { brand, useTheme } from '../../theme';

export default function Phone() {
  const { c } = useTheme();
  const [d, setD] = useState('');
  const start = useMutation({
    mutationFn: (phone: string) => backend.startOtp(phone),
    onSuccess: (r, phone) => router.push({ pathname: '/(auth)/otp', params: { phone, dev: r.devCode ?? '' } }),
  });
  const ok = isIndianMobile(d);
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <NavBar back="Back" />
      <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }} keyboardShouldPersistTaps="handled">
        <Progress step={1} />
        <T v="large" accessibilityRole="header">What's your number?</T>
        <T v="sub">We'll text you a code. It's never shown to anyone.</T>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Input value="🇮🇳 +91" editable={false} style={{ width: 104, flexGrow: 0, flexShrink: 0 }} accessibilityLabel="Country code" />
          <Input
            style={{ flex: 1 }} value={prettyPhone(d)} onChangeText={(t) => setD(digits(t))} keyboardType="number-pad" autoFocus
            textContentType="telephoneNumber" autoComplete="tel" placeholder="98470 12345" accessibilityLabel="Mobile number" maxLength={11}
          />
        </View>
        {start.error ? <T v="foot" color={brand.red}>{ApiError.message(start.error)}</T> : null}
        {Platform.OS === 'web' && !MOCK ? <RecaptchaNote /> : null}
      </ScrollView>
      <Bottom>
        <Button kind="warm" title="Send Code" disabled={!ok} loading={start.isPending} onPress={() => start.mutate(`+91${d}`)} />
      </Bottom>
    </KeyboardAvoidingView>
  );
}
