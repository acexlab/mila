import { Image } from 'expo-image';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { demo, MOCK_PHOTOS } from '../../api/mock-backend';
import { Bottom, Button, Gradient, T, Wordmark } from '../../components/ui';
import { LegalLine } from '../../features/legal/LegalLinks';
import { type as ts, useTheme } from '../../theme';

export default function Welcome() {
  const { reduceMotion } = useTheme();
  const enter = (i: number) => (reduceMotion ? undefined : FadeInDown.delay(80 * i).duration(520));
  return (
    <View style={{ flex: 1, backgroundColor: '#0B1C19' }}>
      <StatusBar style="light" />
      <Image source={MOCK_PHOTOS.hero} style={StyleSheet.absoluteFill} contentFit="cover" accessible={false} />
      <Gradient radial colors={['rgba(5,12,10,0.12)', 'rgba(5,12,10,0.5)', 'rgba(5,12,10,0.94)']} locations={[0.1, 0.45, 0.78]} style={StyleSheet.absoluteFill} />
      <View style={{ flex: 1, justifyContent: 'flex-end', paddingHorizontal: 20, gap: 14, paddingBottom: 18 }}>
        <Animated.View entering={enter(0)}><Wordmark size={44} /></Animated.View>
        <Animated.View entering={enter(1)}>
          <T v="hero" color="#fff" style={{ fontSize: 46, lineHeight: 46 }} accessibilityRole="header">{'Swipe.\nTalk.\nSay hi.'}</T>
        </Animated.View>
        <Animated.View entering={enter(2)}>
          <T v="sub" color="rgba(255,255,255,0.78)" style={{ maxWidth: 300 }}>
            Meet people in Kerala your way: browse profiles, jump on a one-minute audio match, or start a random chat.
          </T>
        </Animated.View>
      </View>
      <Bottom>
        <Button kind="warm" title="Create Account" onPress={() => { demo.signUp = true; router.push('/(auth)/phone'); }} />
        <Button kind="plain" title="Sign In" textColor="#fff" onPress={() => { demo.signUp = false; router.push('/(auth)/phone'); }} />
        <T v="cap" color="rgba(255,255,255,0.6)" style={{ textAlign: 'center', ...ts.cap }}>For verified adults 18 and over.</T>
        <LegalLine />
      </Bottom>
    </View>
  );
}
