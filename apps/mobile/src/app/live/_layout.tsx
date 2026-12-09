import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

/** Live screens are always dark (deep backwater gradient), whatever the system theme. */
export default function LiveLayout() {
  return (
    <>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#050B0A' }, animation: 'fade', gestureEnabled: false }} />
    </>
  );
}
