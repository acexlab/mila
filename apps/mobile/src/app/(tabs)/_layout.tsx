import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/tabs';
import { TabBar } from '../../components/TabBar';
import { nextOnboardingStep, useMe } from '../../state/queries';

export default function TabsLayout() {
  const me = useMe();
  const step = me.data ? nextOnboardingStep(me.data) : null;
  if (step) return <Redirect href={step} />;
  return (
    <Tabs tabBar={(p) => <TabBar {...p} />} screenOptions={{ headerShown: false, animation: 'fade' }}>
      <Tabs.Screen name="discover" />
      <Tabs.Screen name="live" />
      <Tabs.Screen name="matches" />
      <Tabs.Screen name="you" />
    </Tabs>
  );
}

